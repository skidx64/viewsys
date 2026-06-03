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

function getCategory(type: string): NodeCategory {
  const t = type.toLowerCase();
  if (t.includes("bucket") || t.includes("s3") || t.includes("volume")) return "storage";
  if (t.includes("instance") || t.includes("virtualmachine") || t.includes("lambda") || t.includes("function") || t.includes("fargate")) return "compute";
  if (t.includes("database") || t.includes("rds") || t.includes("dynamodb") || t.includes("table")) return "database";
  if (t.includes("queue") || t.includes("sqs") || t.includes("topic") || t.includes("sns")) return "queue";
  if (t.includes("securitygroup") || t.includes("firewall") || t.includes("policy") || t.includes("role")) return "security";
  if (t.includes("loadbalancer") || t.includes("alb") || t.includes("ingress") || t.includes("gateway")) return "ingress";
  if (t.includes("vpc") || t.includes("subnet") || t.includes("route")) return "network";
  return "compute";
}

export async function runCDKParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [];
  let suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.viewsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Viewsys CDK Specialist Agent. Analyze the uploaded AWS CDK code files.
Return a valid JSON object matching the Viewsys AgentOutput schema:
{
  "nodes": [
    { "id": "cdk-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "cdk-...", "to": "cdk-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "CDK-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["cdk-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'cdk-'.`;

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
        const resourceRegex = /const\s+(\w+)\s*=\s*new\s+(?:s3|ec2|rds|sqs|sns|elbv2|lambda|cdk)(?:\.\w+)*\.(\w+)\(\s*(?:this|scope)\s*,\s*["']([^"']+)["']/g;
        let match;

        // Extract nodes
        while ((match = resourceRegex.exec(file.content)) !== null) {
          const [, varName, resType, resName] = match;
          const localId = `cdk-${varName.toLowerCase()}`;
          const cat = getCategory(resType);
          
          nodes.push({
            id: localId,
            label: resName,
            sublabel: `CDK · ${resType}`,
            category: cat,
            suggestedX: 0,
            suggestedY: 0,
            sourceRef: `${file.filename}:${nodes.length + 10}`, // approximation
          });

          // Heuristics for dependencies (variable references in constructor)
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
          for (const node of nodes) {
            const otherVar = node.id.replace("cdk-", "");
            if (otherVar !== varName.toLowerCase() && ctorBody.includes(otherVar)) {
              edges.push({ from: node.id, to: localId, label: "references" });
            }
          }
        }

        // Security Checks
        lines.forEach((line, index) => {
          const lineNum = index + 1;

          // CDK-001: Unencrypted Storage / Buckets
          if (line.toLowerCase().includes("bucket") && line.includes("Bucket") && !line.includes("encryption") && !line.includes("BLOCK")) {
            const bucketNode = nodes.find(n => n.category === "storage");
            if (bucketNode) {
              warnings.push({
                ruleId: "CDK-001",
                severity: "high",
                title: "Unencrypted S3 Bucket storage in CDK",
                detail: "Bucket does not specify encryption properties. By default, ensure BucketEncryption.S3_MANAGED or KMS is explicitly defined.",
                sourceRef: `${file.filename}:${lineNum}`,
                nodeIds: [bucketNode.id],
                fixDiff: {
                  before: line,
                  after: line + " // TODO: add encryption: BucketEncryption.S3_MANAGED",
                  language: "typescript"
                }
              });
            }
          }

          // CDK-002: Public Load Balancer
          if (line.includes("internetFacing: true")) {
            const albNode = nodes.find(n => n.category === "ingress");
            warnings.push({
              ruleId: "CDK-002",
              severity: "medium",
              title: "Public Facing ALB Load Balancer",
              detail: "The load balancer is configured with internetFacing: true. Verify if this is intended, or transition it to internal-facing.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: albNode ? [albNode.id] : [],
              fixDiff: {
                before: line,
                after: line.replace("internetFacing: true", "internetFacing: false"),
                language: "typescript"
              }
            });
          }

          // CDK-003: Insecure SSH Wildcard Access
          if (line.includes("Peer.anyIpv4()") && line.includes("Port.tcp(22)")) {
            const sgNode = nodes.find(n => n.category === "security");
            warnings.push({
              ruleId: "CDK-003",
              severity: "high",
              title: "Exposed SSH port to public internet",
              detail: "Security group ingress allows TCP port 22 access from any IPv4 address (Peer.anyIpv4()). Restrict to specific subnet CIDRs.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: sgNode ? [sgNode.id] : [],
              fixDiff: {
                before: line,
                after: line.replace("Peer.anyIpv4()", "Peer.ipv4('10.0.0.0/16')"),
                language: "typescript"
              }
            });
          }

          // CDK-004: Missing DLQ for SQS
          if (line.includes("new sqs.Queue") && !file.content.includes("deadLetterQueue")) {
            const qNode = nodes.find(n => n.category === "queue");
            if (qNode) {
              warnings.push({
                ruleId: "CDK-004",
                severity: "medium",
                title: "Missing Dead Letter Queue for Queue",
                detail: "No Dead Letter Queue (DLQ) is defined for this SQS Queue. Failed message processing could result in silent loss of items.",
                sourceRef: `${file.filename}:${lineNum}`,
                nodeIds: [qNode.id],
              });
            }
          }

          // CDK-005: Plaintext Credentials
          if (/password:\s*['"][^'"]{8,}['"]/i.test(line) || /secret:\s*['"][^'"]{8,}['"]/i.test(line)) {
            warnings.push({
              ruleId: "CDK-005",
              severity: "high",
              title: "Plaintext secret defined in Construct properties",
              detail: "Detected database credentials or secret string defined directly in CDK code. Secrets should be retrieved dynamically via Secrets Manager.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: [],
              fixDiff: {
                before: line,
                after: line.replace(/:.*/, ": SecretValue.secretsManager('my-secret-id')"),
                language: "typescript"
              }
            });
          }
        });

      } catch (err: any) {
        parseErrors.push(`Failed to analyze CDK script: ${err.message}`);
      }
    }

    if (input.options.includeOptimizations && nodes.length > 0) {
      suggestions.push({
        icon: "💡",
        title: "CDK Assets Version Caching",
        detail: "Leverage CDK versioned assets lookup cache configurations to avoid redundant syntheses during CLI deployments.",
        category: "performance",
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
    format: "cdk",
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
