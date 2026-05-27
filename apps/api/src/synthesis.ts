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
} from "@topos/shared";
import { applyCustomRules } from "./rules/customRules";

/**
 * Maps resource categories to standard layout columns (X coordinate).
 */
function getColumnX(category: NodeCategory): number {
  switch (category) {
    case "ingress":
      return 100;
    case "network":
      return 260;
    case "compute":
    case "container":
    case "service":
    case "namespace":
      return 440;
    case "database":
    case "storage":
    case "queue":
    case "source":
    case "sink":
      return 620;
    case "monitor":
    case "security":
    case "external":
    case "alert":
      return 800;
    default:
      return 440;
  }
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

  let currentYOffset = 60;

  for (const output of agentOutputs) {
    const format = output.format;
    const prefix = `${format}-`;
    const formatNodes: string[] = [];

    // Track vertical positions (Y) per column to avoid overlaps
    const columnNodeCounts = new Map<number, number>();
    let formatMaxY = currentYOffset;

    // 1. Process Nodes & calculate layout
    for (const node of output.nodes) {
      const globalId = `${prefix}${node.id}`;
      const cx = getColumnX(node.category);
      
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

    // Advance Y offset for the next swimlane
    currentYOffset = formatMaxY + 120;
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
      cloudProvider: "aws", // Default to AWS for current specialist
      analysisVersion: "1.0.0",
      durationMs: overallDurationMs,
      partialResults: false,
    },
  };
}
