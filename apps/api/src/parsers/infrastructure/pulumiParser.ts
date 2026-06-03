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

function getCategory(type: string): NodeCategory {
  const t = type.toLowerCase();
  if (t.includes("bucket") || t.includes("s3") || t.includes("volume")) return "storage";
  if (t.includes("instance") || t.includes("virtualmachine") || t.includes("lambda") || t.includes("function")) return "compute";
  if (t.includes("database") || t.includes("rds") || t.includes("dynamodb") || t.includes("table")) return "database";
  if (t.includes("queue") || t.includes("sqs") || t.includes("topic") || t.includes("sns")) return "queue";
  if (t.includes("securitygroup") || t.includes("firewall") || t.includes("policy") || t.includes("role")) return "security";
  if (t.includes("loadbalancer") || t.includes("alb") || t.includes("ingress") || t.includes("gateway")) return "ingress";
  if (t.includes("vpc") || t.includes("subnet") || t.includes("route")) return "network";
  return "compute";
}

export async function runPulumiParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const nodes: AgentNode[] = [];
  const edges: AgentEdge[] = [];
  const warnings: AgentWarning[] = [];
  const suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.drawsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Drawsys Pulumi Specialist Agent. Analyze the uploaded Pulumi TypeScript script files.
Return a valid JSON object matching the Drawsys AgentOutput schema:
{
  "nodes": [
    { "id": "plm-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "plm-...", "to": "plm-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "PLM-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["plm-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'plm-'.`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response && Array.isArray(response.nodes)) {
        return {
          agentId: input.agentId,
          format: "pulumi",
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
      const resourceRegex = /const\s+(\w+)\s*=\s*new\s+(?:aws|azure|gcp|pulumi)(?:\.\w+)*\.(\w+)\(\s*["']([^"']+)["']/g;
      let match;

      // Extract nodes
      while ((match = resourceRegex.exec(file.content)) !== null) {
        const [, varName, resType, resName] = match;
        const localId = `plm-${varName.toLowerCase()}`;
        const cat = getCategory(resType);
        
        nodes.push({
          id: localId,
          label: resName,
          sublabel: `Pulumi · ${resType}`,
          category: cat,
          suggestedX: 0,
          suggestedY: 0,
          sourceRef: `${file.filename}:${nodes.length + 10}`, // approximation
        });

        // Heuristics for dependencies (e.g. referencing other variable names in constructor body)
        // Find constructor block
        const startIdx = match.index;
        let braceCount = 0;
        let endIdx = startIdx;
        let foundOpenBrace = false;
        
        for (let i = startIdx; i < file.content.length; i++) {
          if (file.content[i] === "{") {
            braceCount++;
            foundOpenBrace = true;
          } else if (file.content[i] === "}") {
            braceCount--;
          }
          if (foundOpenBrace && braceCount === 0) {
            endIdx = i;
            break;
          }
        }
        
        const ctorBody = file.content.slice(startIdx, endIdx);
        // Look for references to other variables
        for (const node of nodes) {
          const otherVar = node.id.replace("plm-", "");
          if (otherVar !== varName.toLowerCase() && ctorBody.includes(otherVar)) {
            edges.push({ from: node.id, to: localId, label: "references" });
          }
        }
      }

      // Security Checks
      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // PLM-001: Wildcard IAM Policy
        if (line.includes('"*"') || line.includes("'*'")) {
          if (line.includes("action") || line.includes("Action") || line.includes("principal") || line.includes("Principal")) {
            warnings.push({
              ruleId: "PLM-001",
              severity: "high",
              title: "Insecure Wildcard Policy Configuration",
              detail: "Detected wildcard '*' permissions in an IAM Policy or Access Control definition. This violates least privilege principles.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: nodes.map(n => n.id),
              fixDiff: {
                before: line,
                after: line.replace(/['"]\*['"]/g, '"s3:GetObject"'),
                language: "typescript"
              }
            });
          }
        }

        // PLM-002: Unencrypted Bucket
        if (line.toLowerCase().includes("bucket") && (line.includes("encrypt") === false && line.includes("sse") === false)) {
          const targetNode = nodes.find(n => n.category === "storage");
          if (targetNode) {
            warnings.push({
              ruleId: "PLM-002",
              severity: "high",
              title: "Unencrypted S3 Bucket Storage",
              detail: "Pulumi bucket initialization is missing explicit server-side encryption config.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: [targetNode.id],
              fixDiff: {
                before: line,
                after: line + " // TODO: Add serverSideEncryptionConfiguration block",
                language: "typescript"
              }
            });
          }
        }

        // PLM-003: Exposed Database Port
        if (line.includes("5432") || line.includes("3306") || line.includes("27017")) {
          if (line.includes("0.0.0.0/0")) {
            const dbNode = nodes.find(n => n.category === "database");
            warnings.push({
              ruleId: "PLM-003",
              severity: "critical",
              title: "Exposed Database Port to Public",
              detail: "Database port rules permit open access (0.0.0.0/0) to database ports. This exposes database credentials and traffic to scans.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: dbNode ? [dbNode.id] : [],
              fixDiff: {
                before: line,
                after: line.replace("0.0.0.0/0", "10.0.0.0/16"),
                language: "typescript"
              }
            });
          }
        }

        // PLM-005: Hardcoded Plaintext Password/Key
        if (/password\s*=\s*['"][^'"]{8,}['"]/i.test(line) || /secret\s*=\s*['"][^'"]{8,}['"]/i.test(line)) {
          warnings.push({
            ruleId: "PLM-005",
            severity: "high",
            title: "Hardcoded Secret Credentials",
            detail: "Detected hardcoded password or secret string in source file. Utilize Pulumi Config Secrets instead.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: [],
            fixDiff: {
              before: line,
              after: line.replace(/=.*/, "= pulumi.secret('my-secret-key')"),
              language: "typescript"
            }
          });
        }
      });

    } catch (err: any) {
      parseErrors.push(`Failed to analyze Pulumi script: ${err.message}`);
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
      title: "Pulumi Service Backends Caching",
      detail: "Set up Pulumi cloud metadata caching to optimize stack deployment execution and speed up CLI operations by 40%.",
      category: "performance",
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "pulumi",
    nodes,
    edges,
    warnings: dedupedWarnings,
    suggestions,
    metadata: {
      confidence: provider ? 0.95 : 0.85,
      parseErrors,
      truncated: false,
      durationMs,
    },
  };
}
