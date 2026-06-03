import { 
  AgentOutput, 
  DiagramData, 
  DiagramNode, 
  DiagramEdge, 
  DiagramGroup, 
  SecurityWarning, 
  OptimizationSuggestion,
  AgentSummary,
  NodeCategory
} from "@viewsys/shared";
import { applyCustomRules } from "./rules/customRules";

/**
 * Maps resource categories to standard layout columns (X coordinate).
 */
function getColumnX(category: NodeCategory): number {
  switch (category) {
    case "ingress":
      return 100;
    case "network":
      return 460;
    case "compute":
    case "container":
    case "service":
    case "namespace":
      return 820;
    case "database":
    case "storage":
    case "queue":
    case "source":
    case "sink":
      return 1180;
    case "monitor":
    case "security":
    case "external":
    case "alert":
      return 1540;
    default:
      return 820;
  }
}

function getTier(agentId: string): "infrastructure" | "pipeline" | "request-flow" {
  const id = agentId.toLowerCase();
  if (id.includes("airflow") || id.includes("dbt") || id.includes("spark") || id.includes("glue") || id.includes("flink")) {
    return "pipeline";
  }
  if (id.includes("request-flow")) {
    return "request-flow";
  }
  return "infrastructure";
}

/**
 * Synthesizes outputs from multiple specialist agents into a single unified DiagramData object.
 */
export function synthesize(
  agentOutputs: AgentOutput[],
  sourceFiles: string[],
  overallDurationMs: number,
  customRulesYaml?: string
): DiagramData {
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const groups: DiagramGroup[] = [];
  const warnings: SecurityWarning[] = [];
  const suggestions: OptimizationSuggestion[] = [];
  const agents: AgentSummary[] = [];

  const tierYOffsets: Record<"infrastructure" | "pipeline" | "request-flow", number> = {
    "infrastructure": 60,
    "pipeline": 60,
    "request-flow": 60,
  };

  const tierXOffsets: Record<"infrastructure" | "pipeline" | "request-flow", number> = {
    "infrastructure": 0,
    "pipeline": 2000,
    "request-flow": 4000,
  };

  for (const output of agentOutputs) {
    const format = output.format;
    const prefix = `${format}-`;
    const formatNodes: string[] = [];
    const tier = getTier(output.agentId);
    const currentYOffset = tierYOffsets[tier];
    const xOffset = tierXOffsets[tier];

    // Track vertical positions (Y) per column to avoid overlaps
    const columnNodeCounts = new Map<number, number>();
    let formatMaxY = currentYOffset;

    // 1. Process Nodes & calculate layout
    for (const node of output.nodes) {
      const globalId = `${prefix}${node.id}`;
      const cx = getColumnX(node.category) + xOffset;
      
      // Calculate Y coordinate based on column density within this format's swimlane
      const currentCount = columnNodeCounts.get(cx) || 0;
      const cy = currentYOffset + currentCount * 110;
      columnNodeCounts.set(cx, currentCount + 1);

      if (cy + 64 > formatMaxY) {
        formatMaxY = cy + 64;
      }

      nodes.push({
        id: globalId,
        label: node.label,
        sublabel: node.sublabel,
        category: node.category,
        x: cx,
        y: cy,
        agentId: output.agentId,
        sourceRef: node.sourceRef,
        description: node.description,
        framework: node.framework,
        designPatterns: node.designPatterns,
        dbOrms: node.dbOrms,
        authSecurity: node.authSecurity,
      });

      formatNodes.push(globalId);
    }

    // 2. Process Edges
    for (const edge of output.edges) {
      edges.push({
        from: `${prefix}${edge.from}`,
        to: `${prefix}${edge.to}`,
        label: edge.label,
      });
    }

    // 3. Process Groups or Auto-create Swimlanes
    if (output.groups && output.groups.length > 0) {
      for (const group of output.groups) {
        groups.push({
          id: `${prefix}${group.id}`,
          label: group.label,
          nodes: group.nodes.map(nId => `${prefix}${nId}`),
          color: "#7B61FF",
          agentId: output.agentId,
        });
      }
    } else if (formatNodes.length > 0) {
      const colorMap: Record<string, string> = {
        "terraform": "#7B61FF",
        "kubernetes": "#00D4FF",
        "docker-compose": "#00FF87",
        "cloudformation": "#FF8C00",
        "pulumi": "#F7007F",
        "cdk": "#FF9900",
        "laravel": "#FF2D20",
        "express": "#3fb950",
        "django": "#092E20",
        "springboot": "#6DB33F",
        "nestjs": "#E0234E",
        "rails": "#CC0000",
      };
      const labelMap: Record<string, string> = {
        "terraform": "Terraform Stack",
        "kubernetes": "Kubernetes Resources",
        "docker-compose": "Docker Compose Stack",
        "cloudformation": "CloudFormation Stack",
        "pulumi": "Pulumi Stack",
        "cdk": "AWS CDK Stack",
        "laravel": "Laravel App Flow",
        "express": "Express.js App Flow",
        "django": "Django App Flow",
        "springboot": "Spring Boot App Flow",
        "nestjs": "NestJS App Flow",
        "rails": "Ruby on Rails App Flow",
      };

      groups.push({
        id: `${prefix}swimlane`,
        label: labelMap[format] || `${format.toUpperCase()} Workspace`,
        nodes: formatNodes,
        color: colorMap[format] || "#abb2b9",
        agentId: output.agentId,
      });
    }

    // 4. Process Warnings
    for (const warn of output.warnings) {
      warnings.push({
        ruleId: warn.ruleId,
        severity: warn.severity,
        title: warn.title,
        detail: warn.detail,
        fix: warn.fix,
        fixDiff: warn.fixDiff,
        sourceRef: warn.sourceRef,
        nodeIds: warn.nodeIds.map(nId => `${prefix}${nId}`),
        agentId: output.agentId,
      });
    }

    // 5. Process Suggestions
    for (const sugg of output.suggestions) {
      suggestions.push({
        icon: sugg.icon,
        title: sugg.title,
        detail: sugg.detail,
        category: sugg.category,
        agentId: output.agentId,
      });
    }

    // 6. Record Agent Summaries
    agents.push({
      agentId: output.agentId,
      format: output.format,
      status: output.metadata.parseErrors.length > 0 ? "error" : "complete",
      durationMs: output.metadata.durationMs,
      nodeCount: output.nodes.length,
      warningCount: output.warnings.length,
      confidence: output.metadata.confidence,
    });

    // Advance Y offset for the next swimlane within this tier
    tierYOffsets[tier] = formatMaxY + 120;
  }

  // 7. Resolve Cross-Agent / Cross-File dependencies
  // E.g. A Kubernetes Pod or Docker Compose container referencing a Terraform RDS instance or AWS ALB.
  for (const nodeA of nodes) {
    for (const nodeB of nodes) {
      if (nodeA.id !== nodeB.id && nodeA.agentId !== nodeB.agentId) {
        const nameA = nodeA.label.toLowerCase();
        const nameB = nodeB.label.toLowerCase();

        // Heuristic: Docker Compose service routing to Kubernetes service/deployment
        if (
          nodeA.agentId === "docker-compose-agent" &&
          nodeB.agentId === "kubernetes-agent" &&
          (nameA.includes("web") || nameA.includes("frontend") || nameA.includes("app")) &&
          (nameB.includes("api") || nameB.includes("service"))
        ) {
          const exists = edges.some(e => e.from === nodeA.id && e.to === nodeB.id);
          if (!exists) {
            edges.push({
              from: nodeA.id,
              to: nodeB.id,
              label: "connects",
            });
          }
        }

        // Heuristic: K8s container connecting to a database
        if (
          (nodeA.category === "container" || nodeA.category === "compute") &&
          nodeB.category === "database" &&
          (nameA.includes("web") || nameA.includes("api") || nameA.includes("app"))
        ) {
          // Check if there is already an edge
          const exists = edges.some(e => e.from === nodeA.id && e.to === nodeB.id);
          if (!exists) {
            edges.push({
              from: nodeA.id,
              to: nodeB.id,
              label: "queries",
            });
          }
        }

        // Heuristic: Kubernetes Ingress routing to public load balancer
        if (
          nodeA.category === "ingress" &&
          nodeB.category === "ingress" &&
          nodeA.id.startsWith("kubernetes-") &&
          nodeB.id.startsWith("terraform-")
        ) {
          const exists = edges.some(e => e.from === nodeB.id && e.to === nodeA.id);
          if (!exists) {
            edges.push({
              from: nodeB.id,
              to: nodeA.id,
              label: "binds",
            });
          }
        }
      }
    }
  }

  // 7.5 Cross-Layer Security & Auth correlation rules
  const hasFrontendInsecureToken = warnings.some(w => w.ruleId === "FE-001");
  const hasDBInstance = nodes.some(n => n.id.includes("db") || n.id.includes("rds") || n.id.includes("postgres") || n.id.includes("mysql"));
  if (hasFrontendInsecureToken && hasDBInstance) {
    warnings.push({
      ruleId: "SEC-COR-001",
      severity: "high",
      title: "Cross-Layer Vulnerability: Insecure Frontend Token storage with Backend DB access",
      detail: "Application stores authentication tokens in localStorage on the Frontend while referencing a backend database. Under an XSS compromise, attackers can query backend DB services directly.",
      sourceRef: "cross-layer-analysis",
      nodeIds: nodes.filter(n => n.id.includes("auth") || n.id.includes("db") || n.id.includes("rds")).map(n => n.id),
      agentId: "cross-layer-analyzer"
    });
  }

  const hasInsecureHttp = warnings.some(w => w.ruleId === "FE-002");
  if (hasInsecureHttp) {
    warnings.push({
      ruleId: "SEC-COR-002",
      severity: "critical",
      title: "Cross-Layer Security Alert: Plain-text HTTP protocol used between layers",
      detail: "Frontend requests travel over unencrypted HTTP, violating secure transport guidelines for Backend Services and cloud API Network Gateways.",
      sourceRef: "cross-layer-analysis",
      nodeIds: nodes.filter(n => n.id.includes("api") || n.id.includes("gateway") || n.id.includes("ingress")).map(n => n.id),
      agentId: "cross-layer-analyzer"
    });
  }

  // 8. Apply local custom rules if present
  if (customRulesYaml) {
    const customWarnings = applyCustomRules(customRulesYaml, nodes);
    warnings.push(...customWarnings);
  }

  // Deduplicate warnings globally
  const seenWarnings = new Set<string>();
  const dedupedWarnings = warnings.filter(w => {
    const key = `${w.ruleId}-${w.nodeIds.join(",")}`;
    if (seenWarnings.has(key)) return false;
    seenWarnings.add(key);
    return true;
  });

  // Determine overall cloud provider for metadata
  let awsCount = 0;
  let gcpCount = 0;
  let azureCount = 0;

  for (const node of nodes) {
    const label = (node.label || "").toLowerCase();
    const sublabel = (node.sublabel || "").toLowerCase();
    const id = (node.id || "").toLowerCase();
    const agentId = (node.agentId || "").toLowerCase();
    const sourceRef = (node.sourceRef || "").toLowerCase();

    if (
      label.includes("gcp") || sublabel.includes("gcp") || id.includes("gcp") ||
      label.includes("google") || sublabel.includes("google") ||
      label.includes("gcs") || label.includes("bigquery") || label.includes("gke") ||
      sublabel.includes("gcs") || sublabel.includes("bigquery") || sublabel.includes("gke") ||
      sourceRef.includes("google") || sourceRef.includes("gcp") ||
      agentId.includes("gcp")
    ) {
      gcpCount++;
    } else if (
      label.includes("azure") || sublabel.includes("azure") || id.includes("azure") ||
      label.includes("microsoft") || label.includes("aks") ||
      sublabel.includes("aks") ||
      sourceRef.includes("azure") || agentId.includes("azure")
    ) {
      azureCount++;
    } else if (
      label.includes("aws") || sublabel.includes("aws") || id.includes("aws") ||
      label.includes("amazon") || sublabel.includes("amazon") ||
      label.includes("s3") || label.includes("rds") || label.includes("vpc") ||
      label.includes("lambda") || label.includes("dynamodb") ||
      agentId.includes("cloudformation") || agentId.includes("cdk") || agentId.includes("glue") ||
      sourceRef.includes("aws") || sourceRef.includes("amazon") || sourceRef.includes("s3")
    ) {
      awsCount++;
    }
  }

  let finalCloudProvider: "aws" | "gcp" | "azure" | "multi" | "on-prem" = "aws";
  const activeProviders = [];
  if (awsCount > 0) activeProviders.push("aws");
  if (gcpCount > 0) activeProviders.push("gcp");
  if (azureCount > 0) activeProviders.push("azure");

  if (activeProviders.length > 1) {
    finalCloudProvider = "multi";
  } else if (activeProviders.length === 1) {
    finalCloudProvider = activeProviders[0] as any;
  } else {
    finalCloudProvider = "on-prem";
  }

  return {
    title: agentOutputs.length === 1 ? `${agentOutputs[0].format.toUpperCase()} Diagram` : "Synthesized Architecture",
    fileType: agentOutputs.length === 1 ? agentOutputs[0].format as any : "mixed",
    diagramType: "infrastructure",
    nodes,
    edges,
    groups: groups.length > 0 ? groups : undefined,
    warnings: dedupedWarnings,
    suggestions,
    agents,
    metadata: {
      sourceFiles,
      totalResources: nodes.length,
      cloudProvider: finalCloudProvider,
      analysisVersion: "1.0.0",
      durationMs: overallDurationMs,
      partialResults: false,
    },
  };
}
