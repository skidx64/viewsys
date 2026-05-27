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
import { K8sDocument, checkK8sRules } from "../rules/kubernetesRules";

function getCategory(kind: string): NodeCategory {
  const k = kind.toLowerCase();
  if (k === "service" || k === "ingress") {
    return "ingress";
  }
  if (["pod", "deployment", "statefulset", "daemonset", "job", "cronjob", "replicaset"].includes(k)) {
    return "container";
  }
  if (["persistentvolume", "persistentvolumeclaim", "configmap", "secret"].includes(k)) {
    return "storage";
  }
  if (["serviceaccount", "role", "clusterrole", "rolebinding", "clusterrolebinding", "networkpolicy"].includes(k)) {
    return "security";
  }
  return "container";
}

export async function runKubernetesAgent(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const documents: K8sDocument[] = [];

  // Parse YAML files
  for (const file of input.files) {
    try {
      // js-yaml loadAll handles multi-document files (separated by ---)
      const docs = yaml.loadAll(file.content);
      let lineNum = 1; // Approximate line tracking since loadAll doesn't return source line

      for (const rawDoc of docs) {
        if (rawDoc && typeof rawDoc === "object") {
          const docObj = rawDoc as any;
          if (docObj.apiVersion && docObj.kind && docObj.metadata?.name) {
            documents.push({
              file: file.filename,
              line: lineNum,
              apiVersion: docObj.apiVersion,
              kind: docObj.kind,
              metadata: {
                name: docObj.metadata.name,
                namespace: docObj.metadata.namespace,
                labels: docObj.metadata.labels || {},
                annotations: docObj.metadata.annotations || {},
              },
              spec: docObj.spec || {},
            });
          }
        }
        lineNum += 20; // approximate increment per document block
      }
    } catch (err: any) {
      parseErrors.push(`Failed to parse Kubernetes YAML in ${file.filename}: ${err.message}`);
    }
  }

  // Evaluate deterministic rules
  const deterministicWarnings = checkK8sRules(documents);

  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [...deterministicWarnings];
  let suggestions: AgentSuggestion[] = [];

  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    // --- Layer 2: Gemini AI Analysis ---
    try {
      const response = await callGeminiK8sAI(apiKey, input.files, deterministicWarnings);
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

  // Offline default mapper fallback
  if (nodes.length === 0) {
    const mappedNodesMap = new Map<string, AgentNode>();

    for (const doc of documents) {
      const localId = `k8s-${doc.kind.toLowerCase()}-${doc.metadata.name}`;
      const cat = getCategory(doc.kind);

      let sublabel = doc.kind;
      if (doc.metadata.namespace) {
        sublabel += ` · ns:${doc.metadata.namespace}`;
      }

      mappedNodesMap.set(localId, {
        id: localId,
        label: doc.metadata.name,
        sublabel,
        category: cat,
        suggestedX: 0,
        suggestedY: 0,
        sourceRef: `${doc.file}:${doc.line}`,
      });
    }

    nodes = Array.from(mappedNodesMap.values());

    // Resolve dependencies/linkages within Kubernetes workspace
    for (const doc of documents) {
      const currentId = `k8s-${doc.kind.toLowerCase()}-${doc.metadata.name}`;

      // 1. Service Account dependencies
      let saName: string | null = null;
      if (doc.kind === "Pod") {
        saName = doc.spec?.serviceAccountName || doc.spec?.serviceAccount;
      } else if (["Deployment", "StatefulSet", "DaemonSet", "Job"].includes(doc.kind)) {
        saName = doc.spec?.template?.spec?.serviceAccountName || doc.spec?.template?.spec?.serviceAccount;
      }
      if (saName) {
        const saId = `k8s-serviceaccount-${saName}`;
        if (mappedNodesMap.has(saId)) {
          edges.push({ from: saId, to: currentId, label: "uses" });
        }
      }

      // 2. Service to Pod Selector mapping
      if (doc.kind === "Service" && doc.spec?.selector) {
        const serviceSelectors = doc.spec.selector;
        for (const targetDoc of documents) {
          if (["Deployment", "StatefulSet", "DaemonSet", "Pod"].includes(targetDoc.kind)) {
            const podLabels = targetDoc.kind === "Pod" 
              ? targetDoc.metadata.labels 
              : targetDoc.spec?.template?.metadata?.labels || targetDoc.metadata.labels;

            // Check if service selector matches pod labels
            let matches = true;
            for (const [key, val] of Object.entries(serviceSelectors)) {
              if (podLabels[key] !== val) {
                matches = false;
                break;
              }
            }
            if (matches) {
              const targetId = `k8s-${targetDoc.kind.toLowerCase()}-${targetDoc.metadata.name}`;
              edges.push({ from: currentId, to: targetId, label: "routes" });
            }
          }
        }
      }

      // 3. Ingress to Service mapping
      if (doc.kind === "Ingress" && doc.spec?.rules) {
        for (const rule of doc.spec.rules) {
          const paths = rule.http?.paths || [];
          for (const p of paths) {
            const svcName = p.backend?.service?.name || p.backend?.serviceName;
            if (svcName) {
              const svcId = `k8s-service-${svcName}`;
              if (mappedNodesMap.has(svcId)) {
                edges.push({ from: currentId, to: svcId, label: "forwards" });
              }
            }
          }
        }
      }
    }

    // Dedup warning lists
    const seenWarnings = new Set<string>();
    warnings = warnings.filter(w => {
      const key = `${w.ruleId}-${w.nodeIds.join(",")}`;
      if (seenWarnings.has(key)) return false;
      seenWarnings.add(key);
      return true;
    });

    // Provide default suggestions
    if (input.options.includeOptimizations) {
      const hasIngress = documents.some(d => d.kind === "Ingress");
      const hasDeployments = documents.some(d => d.kind === "Deployment");

      if (hasIngress) {
        suggestions.push({
          icon: "⚡",
          title: "Kubernetes Ingress caching",
          detail: "Enable ingress controller response caching (e.g. proxy-buffering) to reduce downstream container loads by up to 40%.",
          category: "performance",
        });
      }
      if (hasDeployments) {
        suggestions.push({
          icon: "💡",
          title: "Horizontal Pod Autoscaler (HPA)",
          detail: "Configure HPA targeting CPU/Memory utilization to auto-scale replicas during spikes, reducing idle instance run-rate costs.",
          category: "cost",
        });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "kubernetes",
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

async function callGeminiK8sAI(
  apiKey: string,
  files: any[],
  deterministicWarnings: AgentWarning[]
): Promise<any> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${apiKey}`;

  const prompt = `
You are the Topos Kubernetes Specialist Agent. Analyze the uploaded Kubernetes config files.
Return a valid JSON object matching the Topos AgentOutput schema:
{
  "nodes": [
    { "id": "k8s-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "..." }
  ],
  "edges": [
    { "from": "k8s-...", "to": "k8s-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "K8S-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "...", "nodeIds": ["k8s-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability" }
  ]
}

DO NOT include markdown fences, wrap in brackets directly. Here are files:
${files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n")}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'k8s-'.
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
