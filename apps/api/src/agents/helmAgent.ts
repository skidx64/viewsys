import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
  NodeCategory
} from "@topos/shared";

function getCategory(resType: string): NodeCategory {
  const r = resType.toLowerCase();
  if (r.includes("serviceaccount") || r.includes("security") || r.includes("rbac")) return "security";
  if (r.includes("service") || r.includes("ingress") || r.includes("route")) return "ingress";
  if (r.includes("deployment") || r.includes("statefulset") || r.includes("daemonset") || r.includes("pod")) return "container";
  if (r.includes("persistentvolume") || r.includes("volume") || r.includes("pvc")) return "storage";
  return "container";
}

export async function runHelmAgent(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const nodes: AgentNode[] = [];
  const edges: AgentEdge[] = [];
  const warnings: AgentWarning[] = [];
  const suggestions: AgentSuggestion[] = [];

  for (const file of input.files) {
    try {
      const lines = file.content.split("\n");
      
      // Node extraction: scan values.yaml and templates for component structures
      // For Helm, we look for service definitions, service accounts, and resource groups
      let hasService = false;
      let hasSA = false;
      let hasDeployment = false;

      lines.forEach((line) => {
        if (/^\s*serviceAccount:\s*$/i.test(line) || /^\s*create:\s*true\s*$/i.test(line)) {
          hasSA = true;
        }
        if (/^\s*service:\s*$/i.test(line) || /^\s*port:\s*\d+/i.test(line)) {
          hasService = true;
        }
        if (/^\s*image:\s*$/i.test(line) || /^\s*repository:\s*/i.test(line)) {
          hasDeployment = true;
        }
      });

      const filename = file.filename.toLowerCase();

      if (hasSA || filename.includes("serviceaccount")) {
        nodes.push({
          id: "helm-sa",
          label: "Chart ServiceAccount",
          sublabel: "Helm Chart · ServiceAccount",
          category: "security",
          suggestedX: 0,
          suggestedY: 0,
          sourceRef: `${file.filename}:1`,
        });
      }

      if (hasDeployment || filename.includes("deployment") || filename.includes("pod")) {
        nodes.push({
          id: "helm-deployment",
          label: "Chart Deployment",
          sublabel: "Helm Chart · Workload",
          category: "container",
          suggestedX: 0,
          suggestedY: 0,
          sourceRef: `${file.filename}:1`,
        });
      }

      if (hasService || filename.includes("service")) {
        nodes.push({
          id: "helm-service",
          label: "Chart Service",
          sublabel: "Helm Chart · Service Routing",
          category: "ingress",
          suggestedX: 0,
          suggestedY: 0,
          sourceRef: `${file.filename}:1`,
        });
      }

      // Generate dependencies
      if (hasSA && hasDeployment) {
        edges.push({ from: "helm-sa", to: "helm-deployment", label: "authorizes" });
      }
      if (hasDeployment && hasService) {
        edges.push({ from: "helm-service", to: "helm-deployment", label: "targets" });
      }

      // Security Checks on lines
      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // --- HLM-001: Privileged container ---
        if (/privileged:\s*true/i.test(line) || /allowPrivilegeEscalation:\s*true/i.test(line)) {
          warnings.push({
            ruleId: "HLM-001",
            severity: "critical",
            title: "Helm privileged context active",
            detail: "Helm values template sets container privilege settings to true, bypassing host boundary isolation.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.some(n => n.id === "helm-deployment") ? ["helm-deployment"] : [],
            fixDiff: {
              before: line,
              after: line.replace(/true/gi, "false"),
              language: "yaml"
            }
          });
        }

        // --- HLM-002: Plaintext secrets in values ---
        if (/password\s*:\s*['"][^'"]+['"]/i.test(line) || /adminPassword\s*:\s*['"][^'"]+['"]/i.test(line)) {
          warnings.push({
            ruleId: "HLM-002",
            severity: "critical",
            title: "Plaintext secrets in Helm values",
            detail: "Detected hardcoded password or token inside default values.yaml configuration. Migrate to Helm secrets or use K8s secrets reference.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: [],
            fixDiff: {
              before: line,
              after: line.replace(/:\s*['"].+['"]/i, ": \"{{ .Values.secrets.adminPassword }}\""),
              language: "yaml"
            }
          });
        }

        // --- HLM-003: Resource limits missing ---
        if (/resources:\s*\{\s*\}/i.test(line) || /^\s*resources:\s*$/i.test(line)) {
          // If resource requests are empty
          const targetNode = nodes.find(n => n.id === "helm-deployment");
          if (targetNode) {
            warnings.push({
              ruleId: "HLM-003",
              severity: "medium",
              title: "Default resource boundaries missing",
              detail: "Workload properties are missing CPU/Memory resources config. Define limits to prevent starvation.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: [targetNode.id],
              fixDiff: {
                before: line,
                after: line.replace(/\{\s*\}/, "") + "\n  limits:\n    cpu: 500m\n    memory: 512Mi",
                language: "yaml"
              }
            });
          }
        }

        // --- HLM-004: Automount ServiceAccount Token ---
        if (line.includes("automountServiceAccountToken:") && line.includes("true")) {
          warnings.push({
            ruleId: "HLM-004",
            severity: "low",
            title: "Automount ServiceAccount Token Enabled",
            detail: "Default ServiceAccount token is auto-mounted in the Pod. Explicitly set to false if cluster API access is not required.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.some(n => n.id === "helm-sa") ? ["helm-sa"] : [],
            fixDiff: {
              before: line,
              after: line.replace("true", "false"),
              language: "yaml"
            }
          });
        }

        // --- HLM-005: Latest Tag drift ---
        if (/tag:\s*['"]?latest['"]?/i.test(line)) {
          warnings.push({
            ruleId: "HLM-005",
            severity: "high",
            title: "Latest image tag configuration",
            detail: "Using 'latest' tag image reference inside deployment specs. This causes unpinned drift in production.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.some(n => n.id === "helm-deployment") ? ["helm-deployment"] : [],
            fixDiff: {
              before: line,
              after: line.replace(/latest/gi, "1.25.3"),
              language: "yaml"
            }
          });
        }
      });

    } catch (err: any) {
      parseErrors.push(`Failed to analyze Helm chart: ${err.message}`);
    }
  }

  // Deduplicate warnings
  const seenWarnings = new Set<string>();
  const dedupedWarnings = warnings.filter(w => {
    const key = `${w.ruleId}-${w.nodeIds.join(",")}-${w.sourceRef}`;
    if (seenWarnings.has(key)) return false;
    seenWarnings.add(key);
    return true;
  });

  if (input.options.includeOptimizations && nodes.length > 0) {
    suggestions.push({
      icon: "💡",
      title: "Use Chart Linting",
      detail: "Enable helm lint in pre-commit hooks to validate templates against standard packaging schemas.",
      category: "observability",
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "helm",
    nodes,
    edges,
    warnings: dedupedWarnings,
    suggestions,
    metadata: {
      confidence: 0.85,
      parseErrors,
      truncated: false,
      durationMs,
    },
  };
}
