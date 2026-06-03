import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
  NodeCategory
} from "@viewsys/shared";
import { callLLMParser } from "../../llmClient";

function getCategory(modelName: string): NodeCategory {
  const m = modelName.toLowerCase();
  if (m.includes("stg_") || m.includes("staging")) return "source";
  if (m.includes("fct_") || m.includes("fact") || m.includes("dim_") || m.includes("dimension")) return "transform";
  if (m.includes("rpt_") || m.includes("report") || m.includes("mart") || m.includes("dashboard")) return "sink";
  return "transform";
}

export async function runDBTParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const nodes: AgentNode[] = [];
  const edges: AgentEdge[] = [];
  const warnings: AgentWarning[] = [];
  const suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.viewsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Viewsys dbt Specialist Agent. Analyze the uploaded dbt SQL model and configuration files.
Return a valid JSON object matching the Viewsys AgentOutput schema:
{
  "nodes": [
    { "id": "dbt-model-...", "label": "...", "sublabel": "...", "category": "source|transform|sink", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "dbt-model-...", "to": "dbt-model-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "DBT-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["dbt-model-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'dbt-model-'.`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response && Array.isArray(response.nodes)) {
        return {
          agentId: input.agentId,
          format: "dbt",
          nodes: response.nodes,
          edges: response.edges || [],
          warnings: response.warnings || [],
          suggestions: response.suggestions || [],
          metadata: {
            confidence: 0.95,
            parseErrors: [],
            truncated: false,
            durationMs: Date.now() - startTime,
          }
        };
      }
    } catch (err: any) {
      parseErrors.push(`LLM Agentic analysis failed: ${err.message}. Falling back to rule engine.`);
    }
  }

  for (const file of input.files) {
    try {
      const lines = file.content.split("\n");
      const filename = file.filename;
      
      // Extract model name from filename (e.g., "stg_users.sql" -> "stg_users")
      const isSqlModel = filename.endsWith(".sql");
      const modelName = filename.replace(/\.[^/.]+$/, "");
      const localId = `dbt-model-${modelName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;

      if (isSqlModel) {
        // 1. Add model node
        nodes.push({
          id: localId,
          label: modelName,
          sublabel: `dbt · Model (${getCategory(modelName)})`,
          category: getCategory(modelName),
          suggestedX: 0,
          suggestedY: 0,
          sourceRef: `${file.filename}:1`,
        });

        // 2. Parse references: {{ ref('some_model') }}
        const refRegex = /\{\{\s*ref\(['"]([^'"]+)['"]\)\s*\}\}/g;
        let match;
        while ((match = refRegex.exec(file.content)) !== null) {
          const [, refModelName] = match;
          const refLocalId = `dbt-model-${refModelName.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
          
          // Add the dependency edge
          edges.push({
            from: refLocalId,
            to: localId,
            label: "references",
          });
        }

        // Parse sources: {{ source('raw_source', 'table_name') }}
        const sourceRegex = /\{\{\s*source\(['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\)\s*\}\}/g;
        while ((match = sourceRegex.exec(file.content)) !== null) {
          const [, sourceSchema, tableName] = match;
          const sourceId = `dbt-source-${sourceSchema.toLowerCase()}-${tableName.toLowerCase()}`;
          
          // Ensure source node exists
          if (!nodes.some(n => n.id === sourceId)) {
            nodes.push({
              id: sourceId,
              label: `${sourceSchema}.${tableName}`,
              sublabel: "dbt · Raw Data Source",
              category: "source",
              suggestedX: 0,
              suggestedY: 0,
              sourceRef: `${file.filename}:1`,
            });
          }

          edges.push({
            from: sourceId,
            to: localId,
            label: "ingests",
          });
        }
      }

      // Security Checks on lines
      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // --- DBT-001: Plaintext credential fallback ---
        if (/password\s*:\s*['"][^'"]+['"]/i.test(line) && !line.includes("env_var")) {
          warnings.push({
            ruleId: "DBT-001",
            severity: "critical",
            title: "Plaintext dbt credential fallback",
            detail: "dbt profile defines a plaintext password. Replace it with the env_var macro (e.g. env_var('DBT_ENV_SECRET_PASSWORD')).",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: [],
            fixDiff: {
              before: line,
              after: line.replace(/:\s*['"].+['"]/i, ": \"{{ env_var('DBT_PASSWORD') }}\""),
              language: "yaml"
            }
          });
        }
      });

    } catch (err: any) {
      parseErrors.push(`Failed to analyze dbt resource: ${err.message}`);
    }
  }

  // DBT-002: Detect unreferenced models (dead code detection)
  if (nodes.length > 0) {
    const references = new Set(edges.map(e => e.from));
    nodes.forEach(node => {
      // If it is a model (not a raw source) and nothing references it downstream
      if (node.id.startsWith("dbt-model-") && !references.has(node.id) && node.category === "transform") {
        warnings.push({
          ruleId: "DBT-002",
          severity: "low",
          title: "Unreferenced dbt model detected",
          detail: `Model '${node.label}' is defined but not referenced by any downstream models. Consider auditing for cleanup.`,
          sourceRef: node.sourceRef,
          nodeIds: [node.id],
        });
      }
    });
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
      title: "Add Schema Tests",
      detail: "Add schema validations (not_null, unique) for all primary keys in schema.yml to ensure data quality.",
      category: "reliability",
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "dbt",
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
