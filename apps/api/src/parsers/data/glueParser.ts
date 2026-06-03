import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
  NodeCategory
} from "@drawsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runGlueParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [];
  let suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.drawsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Drawsys AWS Glue Specialist Agent. Analyze the uploaded AWS Glue script or configuration files.
Return a valid JSON object matching the Drawsys AgentOutput schema:
{
  "nodes": [
    { "id": "glue-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "glue-...", "to": "glue-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "GLU-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["glue-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'glue-'.`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response) {
        nodes = response.nodes || [];
        edges = response.edges || [];
        warnings = response.warnings || [];
        suggestions = response.suggestions || [];
      }
    } catch (err: any) {
      parseErrors.push(`LLM analysis failed: ${err.message}. Falling back to rule engine mapping.`);
    }
  }

  // Offline default mapper
  if (nodes.length === 0) {
    for (const file of input.files) {
      try {
        const lines = file.content.split("\n");
        let hasJob = false;
        let hasSecurityConfig = false;
        let dpuVal = 10; // Default Standard DPU

        // Analyze Glue Job definitions
        lines.forEach((line, index) => {
          const lineNum = index + 1;

          if (line.includes("create_job") || line.includes("aws_glue_job") || line.includes("GlueContext")) {
            hasJob = true;
            if (!nodes.some(n => n.id === "glue-job")) {
              nodes.push({
                id: "glue-job",
                label: "Glue ETL Job",
                sublabel: "AWS Glue · Serverless Spark",
                category: "compute",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
            }
          }

          if (line.includes("SecurityConfiguration") || line.includes("security_configuration")) {
            hasSecurityConfig = true;
          }

          // Match MaxCapacity/DPUs
          const dpuMatch = line.match(/(?:MaxCapacity|max_capacity|NumberOfWorkers|number_of_workers)\s*[:=]\s*(\d+)/i);
          if (dpuMatch) {
            dpuVal = parseInt(dpuMatch[1], 10);
          }

          // --- GLU-001: Plaintext Database connection credential ---
          if (/password\s*[:=]\s*['"][^'"]+['"]/i.test(line) && !line.includes("secretsmanager") && !line.includes("env_var")) {
            warnings.push({
              ruleId: "GLU-001",
              severity: "critical",
              title: "Plaintext connection secret in Glue job",
              detail: "Glue Connection parameter contains hardcoded database password. Fetch credentials from AWS Secrets Manager dynamically.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["glue-job"],
              fixDiff: {
                before: line,
                after: "  password = glue_context.get_secret(\"db_password\")",
                language: "python"
              }
            });
          }
        });

        // --- GLU-002: Missing Glue Security Configuration ---
        if (hasJob && !hasSecurityConfig) {
          warnings.push({
            ruleId: "GLU-002",
            severity: "high",
            title: "Glue Job encryption configuration missing",
            detail: "ETL Job does not reference a Glue SecurityConfiguration. Inter-cluster shuffle files and S3 outputs are unencrypted.",
            sourceRef: `${file.filename}:1`,
            nodeIds: ["glue-job"],
            fixDiff: {
              before: "create_job(",
              after: "create_job(\n    SecurityConfiguration='kms-encrypted-glue-config',",
              language: "python"
            }
          });
        }

        // --- GLU-003: Expensive oversized DPUs ---
        if (hasJob && dpuVal > 15) {
          warnings.push({
            ruleId: "GLU-003",
            severity: "medium",
            title: "Over-provisioned capacity limit config",
            detail: `Glue Job is configured with ${dpuVal} DPUs/Workers. Scale down or configure Auto-scaling to reduce idle serverless fees.`,
            sourceRef: `${file.filename}:1`,
            nodeIds: ["glue-job"],
            fixDiff: {
              before: `MaxCapacity=${dpuVal}`,
              after: "MaxCapacity=2 # Standard Default",
              language: "python"
            }
          });
        }

      } catch (err: any) {
        parseErrors.push(`Failed to analyze Glue template: ${err.message}`);
      }
    }

    if (input.options.includeOptimizations && nodes.length > 0) {
      suggestions.push({
        icon: "💡",
        title: "Activate Glue Autoscaling",
        detail: "Set WorkerType to 'G.1X' or 'G.2X' and enable auto-scaling configuration to adjust worker counts automatically.",
        category: "cost",
      });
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

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "glue",
    nodes,
    edges,
    warnings: dedupedWarnings,
    suggestions,
    metadata: {
      confidence: provider ? 0.90 : 0.80,
      parseErrors,
      truncated: false,
      durationMs,
    },
  };
}
