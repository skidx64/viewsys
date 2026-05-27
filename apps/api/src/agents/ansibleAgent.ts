import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
  NodeCategory
} from "@topos/shared";

function getCategory(moduleName: string): NodeCategory {
  const m = moduleName.toLowerCase();
  if (m.includes("copy") || m.includes("template") || m.includes("file")) return "storage";
  if (m.includes("command") || m.includes("shell") || m.includes("systemd") || m.includes("service")) return "compute";
  if (m.includes("postgresql") || m.includes("mysql") || m.includes("mongodb") || m.includes("db")) return "database";
  if (m.includes("user") || m.includes("group") || m.includes("authorized_key")) return "security";
  if (m.includes("docker") || m.includes("kubernetes") || m.includes("k8s")) return "container";
  if (m.includes("get_url") || m.includes("uri") || m.includes("fetch")) return "ingress";
  return "compute";
}

export async function runAnsibleAgent(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const nodes: AgentNode[] = [];
  const edges: AgentEdge[] = [];
  const warnings: AgentWarning[] = [];
  const suggestions: AgentSuggestion[] = [];

  for (const file of input.files) {
    try {
      const lines = file.content.split("\n");
      
      // Basic playbook task extraction using a simple YAML task block scan
      let currentTaskName = "";
      let currentModuleName = "";
      let taskStartLine = 1;
      
      lines.forEach((line, index) => {
        const lineNum = index + 1;
        const taskMatch = line.match(/^\s*-\s*name:\s*(.+)$/i);
        if (taskMatch) {
          currentTaskName = taskMatch[1].trim().replace(/['"]/g, "");
          taskStartLine = lineNum;
          currentModuleName = "";
        }

        // Try to identify standard modules
        const moduleMatch = line.match(/^\s*(ansible\.builtin\.\w+|amazon\.aws\.\w+|community\.docker\.\w+|copy|template|shell|command|file|apt|yum|pip|git|service|uri|get_url):\s*/);
        if (moduleMatch && currentTaskName) {
          currentModuleName = moduleMatch[1].trim();
          const localId = `ans-task-${currentTaskName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
          
          // Deduplicate nodes
          if (!nodes.some(n => n.id === localId)) {
            nodes.push({
              id: localId,
              label: currentTaskName,
              sublabel: `Ansible · ${currentModuleName}`,
              category: getCategory(currentModuleName),
              suggestedX: 0,
              suggestedY: 0,
              sourceRef: `${file.filename}:${taskStartLine}`,
            });
          }
        }

        // --- ANS-001: Plaintext secret credentials ---
        if (/password\s*:\s*['"][^'"]+['"]/i.test(line) || /secret_key\s*:\s*['"][^'"]+['"]/i.test(line)) {
          warnings.push({
            ruleId: "ANS-001",
            severity: "critical",
            title: "Plaintext credentials in playbook",
            detail: "Playbook defines hardcoded password or secret string. Migrate to ansible-vault encryption or use environment lookups.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.length > 0 ? [nodes[nodes.length - 1].id] : [],
            fixDiff: {
              before: line,
              after: line.replace(/:\s*['"].+['"]/i, ": \"{{ vault_secret_password }}\""),
              language: "yaml"
            }
          });
        }

        // --- ANS-002: Insecure file copy permissions ---
        if (line.includes("mode:") && (line.includes("0777") || line.includes("777") || line.includes("a+rwx"))) {
          warnings.push({
            ruleId: "ANS-002",
            severity: "high",
            title: "Insecure File Permissions Configuration",
            detail: "Task assigns overly permissive file access permission mode (0777). Grant narrowest read/write access instead.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.length > 0 ? [nodes[nodes.length - 1].id] : [],
            fixDiff: {
              before: line,
              after: line.replace(/(0777|777|a\+rwx)/, "0640"),
              language: "yaml"
            }
          });
        }

        // --- ANS-003: Overly broad privilege elevation (become) ---
        if (/^\s*become:\s*(yes|true)\s*$/i.test(line) && !line.includes("become_user")) {
          warnings.push({
            ruleId: "ANS-003",
            severity: "medium",
            title: "Wildcard privilege become escalation",
            detail: "Become command escalation enabled globally or on root tasks without defining become_user context.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.length > 0 ? [nodes[nodes.length - 1].id] : [],
            fixDiff: {
              before: line,
              after: line + "\n  become_user: deploy",
              language: "yaml"
            }
          });
        }

        // --- ANS-004: Masked task failure (ignore_errors) ---
        if (/^\s*ignore_errors:\s*(yes|true)\s*$/i.test(line)) {
          warnings.push({
            ruleId: "ANS-004",
            severity: "medium",
            title: "Task execution failure masked",
            detail: "The ignore_errors parameter bypasses command exit validations. Failed steps could silently chain to downstream assets.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.length > 0 ? [nodes[nodes.length - 1].id] : [],
            fixDiff: {
              before: line,
              after: line.replace(/(yes|true)/i, "false"),
              language: "yaml"
            }
          });
        }

        // --- ANS-005: Raw shell script script download ---
        if (/curl\s+.+\|\s*(bash|sh)/.test(line) || /wget\s+.+\|\s*(bash|sh)/.test(line)) {
          warnings.push({
            ruleId: "ANS-005",
            severity: "high",
            title: "Insecure shell execution pipeline",
            detail: "Downloads and executes raw shell script from external domain. Verify script hashes or host package repositories.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.length > 0 ? [nodes[nodes.length - 1].id] : [],
            fixDiff: {
              before: line,
              after: "  # Recommended: Verify and compile script locally before execution",
              language: "yaml"
            }
          });
        }
      });

      // Connect sequential tasks together
      for (let i = 0; i < nodes.length - 1; i++) {
        edges.push({
          from: nodes[i].id,
          to: nodes[i + 1].id,
          label: "then",
        });
      }

    } catch (err: any) {
      parseErrors.push(`Failed to analyze Ansible playbook: ${err.message}`);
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
      title: "Use Ansible Lint",
      detail: "Add ansible-lint check to CI runner to automatically scan style and deprecated playbook parameters.",
      category: "observability",
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "ansible",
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
