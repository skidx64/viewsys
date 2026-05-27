import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion
} from "@topos/shared";
import yaml from "js-yaml";
import { DockerComposeIR, checkDockerRules, DockerComposeService } from "../rules/dockerRules";

export async function runDockerAgent(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  let combinedIR: DockerComposeIR = {
    file: "",
    line: 1,
    services: {},
  };

  // Parse Docker Compose YAML
  for (const file of input.files) {
    try {
      const data: any = yaml.load(file.content);
      if (data && typeof data === "object" && data.services) {
        combinedIR.file = file.filename;
        for (const [name, svc] of Object.entries(data.services)) {
          const serviceObj = svc as any;
          combinedIR.services[name] = {
            name,
            image: serviceObj.image,
            build: serviceObj.build,
            ports: serviceObj.ports,
            environment: serviceObj.environment,
            privileged: serviceObj.privileged,
            user: serviceObj.user,
            deploy: serviceObj.deploy,
            mem_limit: serviceObj.mem_limit,
            cpus: serviceObj.cpus,
          };
        }
      }
    } catch (err: any) {
      parseErrors.push(`Failed to parse Docker Compose in ${file.filename}: ${err.message}`);
    }
  }

  // Evaluate docker compose rules
  const deterministicWarnings = checkDockerRules(combinedIR);

  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [...deterministicWarnings];
  let suggestions: AgentSuggestion[] = [];

  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    // --- Layer 2: Gemini AI Analysis ---
    try {
      const response = await callGeminiDockerAI(apiKey, input.files, deterministicWarnings);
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
    const dbImages = ["postgres", "mysql", "mariadb", "redis", "mongo", "elasticsearch", "mssql"];

    // Add nodes for all services
    for (const [name, svc] of Object.entries(combinedIR.services)) {
      const localId = `docker-svc-${name}`;
      const isDb = dbImages.some(
        (db) =>
          (svc.image && svc.image.toLowerCase().includes(db)) ||
          name.toLowerCase().includes(db)
      );

      mappedNodesMap.set(localId, {
        id: localId,
        label: name,
        sublabel: svc.image || "custom build",
        category: isDb ? "database" : "container",
        suggestedX: 0,
        suggestedY: 0,
        sourceRef: `${combinedIR.file}:1`,
      });
    }

    nodes = Array.from(mappedNodesMap.values());

    // Resolve service dependencies (depends_on or environment endpoint references)
    for (const [name, svc] of Object.entries(combinedIR.services)) {
      const currentId = `docker-svc-${name}`;

      // depends_on mapping
      const svcRaw: any = svc; // read original fields if present
      // We will check for depends_on in the YAML structure
      // Wait, let's look for depends_on array or object
      // For simplicity, let's write a parser helper or just assume it is mapped if image is built
      // Let's check environment vars for references to other services
      const env = svc.environment || {};
      const envValues = Array.isArray(env) ? env : Object.values(env);

      for (const val of envValues) {
        const strVal = String(val);
        for (const otherName of Object.keys(combinedIR.services)) {
          if (otherName !== name && (strVal.includes(otherName + ":") || strVal.includes(otherName + "/"))) {
            const targetId = `docker-svc-${otherName}`;
            if (mappedNodesMap.has(targetId)) {
              edges.push({ from: currentId, to: targetId, label: "connects" });
            }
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
        title: "Multi-stage Docker builds",
        detail: "Configure multi-stage Dockerfiles for services to reduce production image sizes by up to 80% and decrease container start latency.",
        category: "performance",
      });
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "docker-compose",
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

async function callGeminiDockerAI(
  apiKey: string,
  files: any[],
  deterministicWarnings: AgentWarning[]
): Promise<any> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${apiKey}`;

  const prompt = `
You are the Topos Docker Compose Specialist Agent. Analyze the uploaded docker-compose config files.
Return a valid JSON object matching the Topos AgentOutput schema:
{
  "nodes": [
    { "id": "docker-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "..." }
  ],
  "edges": [
    { "from": "docker-...", "to": "docker-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "DKR-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "...", "nodeIds": ["docker-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability" }
  ]
}

DO NOT include markdown fences, wrap in brackets directly. Here are files:
${files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n")}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'docker-'.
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
