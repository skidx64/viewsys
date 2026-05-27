import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
  NodeCategory
} from "@topos/shared";
import yaml from "js-yaml";
import { CloudFormationIR, checkCloudFormationRules, CloudFormationResource } from "../rules/cloudformationRules";

function getCategory(type: string): NodeCategory {
  const t = type.toLowerCase();
  if (t.includes("::s3::") || t.includes("::efs::")) return "storage";
  if (t.includes("::ec2::instance") || t.includes("::ecs::") || t.includes("::lambda::")) return "compute";
  if (t.includes("::rds::") || t.includes("::dynamodb::") || t.includes("::elasticache::")) return "database";
  if (t.includes("::sqs::") || t.includes("::sns::")) return "queue";
  if (t.includes("::ec2::securitygroup") || t.includes("::iam::") || t.includes("::kms::")) return "security";
  if (t.includes("::elasticloadbalancing") || t.includes("::apigateway::")) return "ingress";
  if (t.includes("::cloudwatch::") || t.includes("::logs::")) return "monitor";
  if (t.includes("::ec2::vpc") || t.includes("::ec2::subnet") || t.includes("::ec2::route")) return "network";
  return "compute";
}

export async function runCloudFormationAgent(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const combinedIR: CloudFormationIR = {
    file: "",
    line: 1,
    resources: [],
  };

  for (const file of input.files) {
    try {
      const data: any = yaml.load(file.content);
      if (data && typeof data === "object" && data.Resources) {
        combinedIR.file = file.filename;
        for (const [logicalId, resObj] of Object.entries(data.Resources)) {
          const res = resObj as any;
          if (res && res.Type) {
            combinedIR.resources.push({
              logicalId,
              type: res.Type,
              properties: res.Properties || {},
            });
          }
        }
      }
    } catch (err: any) {
      parseErrors.push(`Failed to parse CloudFormation in ${file.filename}: ${err.message}`);
    }
  }

  // Run deterministic rules
  const deterministicWarnings = checkCloudFormationRules(combinedIR);

  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [...deterministicWarnings];
  let suggestions: AgentSuggestion[] = [];

  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    // --- Layer 2: Gemini AI Analysis ---
    try {
      const response = await callGeminiCfnAI(apiKey, input.files, deterministicWarnings);
      if (response) {
        nodes = response.nodes || [];
        edges = response.edges || [];
        if (response.warnings) {
          warnings.push(...response.warnings);
        }
        suggestions = response.suggestions || [];
      }
    } catch (err: any) {
      parseErrors.push(`Gemini AI analysis failed: ${err.message}. Falling back to rule engine mapping.`);
    }
  }

  // Offline default mapper
  if (nodes.length === 0) {
    const mappedNodesMap = new Map<string, AgentNode>();

    for (const r of combinedIR.resources) {
      const localId = `cfn-${r.logicalId.toLowerCase()}`;
      const cat = getCategory(r.type);

      mappedNodesMap.set(localId, {
        id: localId,
        label: r.logicalId,
        sublabel: r.type.replace("AWS::", ""),
        category: cat,
        suggestedX: 0,
        suggestedY: 0,
        sourceRef: `${combinedIR.file}:1`,
      });
    }

    nodes = Array.from(mappedNodesMap.values());

    // Resolve dependencies within CloudFormation using Ref or Fn::GetAtt references
    for (const r of combinedIR.resources) {
      const currentId = `cfn-${r.logicalId.toLowerCase()}`;
      const propsStr = JSON.stringify(r.properties || {});

      for (const otherRes of combinedIR.resources) {
        if (otherRes.logicalId !== r.logicalId) {
          const matchPattern = `Ref\\s*:\\s*["']?${otherRes.logicalId}["']?|GetAtt\\s*:\\s*\\[\\s*["']?${otherRes.logicalId}["']?`;
          const regex = new RegExp(matchPattern, "i");
          if (regex.test(propsStr)) {
            const targetId = `cfn-${otherRes.logicalId.toLowerCase()}`;
            edges.push({ from: targetId, to: currentId, label: "references" });
          }
        }
      }
    }

    // Dedup warnings
    const seenWarnings = new Set<string>();
    warnings = warnings.filter(w => {
      const key = `${w.ruleId}-${w.nodeIds.join(",")}`;
      if (seenWarnings.has(key)) return false;
      seenWarnings.add(key);
      return true;
    });

    if (input.options.includeOptimizations) {
      suggestions.push({
        icon: "💡",
        title: "AWS CloudFormation StackSets",
        detail: "Use AWS CloudFormation StackSets to deploy resources consistently across multiple accounts and regions in one action.",
        category: "reliability",
      });
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "cloudformation",
    nodes,
    edges,
    warnings,
    suggestions,
    metadata: {
      confidence: apiKey ? 0.95 : 0.85,
      parseErrors,
      truncated: false,
      durationMs,
    },
  };
}

async function callGeminiCfnAI(
  apiKey: string,
  files: any[],
  deterministicWarnings: AgentWarning[]
): Promise<any> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${apiKey}`;

  const prompt = `
You are the Topos CloudFormation Specialist Agent. Analyze the uploaded CloudFormation template files.
Return a valid JSON object matching the Topos AgentOutput schema:
{
  "nodes": [
    { "id": "cfn-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "..." }
  ],
  "edges": [
    { "from": "cfn-...", "to": "cfn-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "CFN-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "...", "nodeIds": ["cfn-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability" }
  ]
}

DO NOT include markdown fences, wrap in brackets directly. Here are files:
${files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n")}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'cfn-'.
`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json" }
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`API returned HTTP ${response.status}`);
  }

  const result = await response.json();
  const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Empty completion from Gemini");
  }

  return JSON.parse(text);
}
