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

export async function runFlinkParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Drawsys Apache Flink Specialist Agent. Analyze the uploaded Flink job files (java/scala source files, config files, properties, etc.).
Return a valid JSON object matching the Drawsys AgentOutput schema:
{
  "nodes": [
    { "id": "flink-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security|source|sink", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "flink-...", "to": "flink-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "FLK-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["flink-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'flink-'.`;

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
        let hasFlinkEnv = false;
        let hasStateBackend = false;
        let hasCheckpointing = false;

        // Extract Flink execution environment and streams
        lines.forEach((line, index) => {
          const lineNum = index + 1;

          if (line.includes("getExecutionEnvironment") || line.includes("StreamExecutionEnvironment")) {
            hasFlinkEnv = true;
            if (!nodes.some(n => n.id === "flink-env")) {
              nodes.push({
                id: "flink-env",
                label: "Flink Stream Environment",
                sublabel: "Flink · Execution context",
                category: "compute",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
            }
          }

          if (line.includes("setStateBackend") || line.includes("state.backend")) {
            hasStateBackend = true;

            // --- FLK-001: Insecure State Backend (MemoryStateBackend) ---
            if (line.includes("MemoryStateBackend") || line.includes("jobmanager")) {
              warnings.push({
                ruleId: "FLK-001",
                severity: "high",
                title: "Memory State Backend in production",
                detail: "Flink job uses MemoryStateBackend/JobManager, which keeps state in memory and drops it on restart. Migrate to RocksDB/HashMap for production storage.",
                sourceRef: `${file.filename}:${lineNum}`,
                nodeIds: ["flink-env"],
                fixDiff: {
                  before: line,
                  after: line.replace("MemoryStateBackend", "EmbeddedRocksDBStateBackend"),
                  language: "java"
                }
              });
            }
          }

          if (line.includes("enableCheckpointing") || line.includes("execution.checkpointing.interval")) {
            hasCheckpointing = true;
          }

          // Match addSource/addSink calls
          const sourceMatch = line.match(/\.addSource\(\s*new\s+(\w+)\(/);
          if (sourceMatch) {
            const sourceName = sourceMatch[1];
            const localId = `flink-source-${sourceName.toLowerCase()}`;
            if (!nodes.some(n => n.id === localId)) {
              nodes.push({
                id: localId,
                label: sourceName,
                sublabel: "Flink · Data Source",
                category: "source",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
              edges.push({ from: localId, to: "flink-env", label: "streams" });
            }
          }

          const sinkMatch = line.match(/\.addSink\(\s*new\s+(\w+)\(/);
          if (sinkMatch) {
            const sinkName = sinkMatch[1];
            const localId = `flink-sink-${sinkName.toLowerCase()}`;
            if (!nodes.some(n => n.id === localId)) {
              nodes.push({
                id: localId,
                label: sinkName,
                sublabel: "Flink · Data Sink",
                category: "sink",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
              edges.push({ from: "flink-env", to: localId, label: "publishes" });
            }
          }

          // --- FLK-003: Plaintext Credentials inside Flink Properties ---
          if (/password\s*[:=]\s*['"][^'"]+['"]/i.test(line) && !line.includes("secrets")) {
            warnings.push({
              ruleId: "FLK-003",
              severity: "critical",
              title: "Plaintext database secret in Flink parameters",
              detail: "Stream configuration defines static plaintext passwords. Utilize Flink ParameterTool env vars or secure vault storage.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["flink-env"],
              fixDiff: {
                before: line,
                after: "  String password = System.getenv(\"FLINK_DB_PASSWORD\");",
                language: "java"
              }
            });
          }
        });

        // --- FLK-002: Missing or overly long Checkpoint interval ---
        if (hasFlinkEnv && !hasCheckpointing) {
          warnings.push({
            ruleId: "FLK-002",
            severity: "high",
            title: "Stream Checkpointing disabled",
            detail: "Flink job environment does not enable checkpointing. Job states cannot recover from crashes, preventing exactly-once delivery guarantees.",
            sourceRef: `${file.filename}:1`,
            nodeIds: ["flink-env"],
            fixDiff: {
              before: "StreamExecutionEnvironment env = StreamExecutionEnvironment.getExecutionEnvironment();",
              after: "StreamExecutionEnvironment env = StreamExecutionEnvironment.getExecutionEnvironment();\nenv.enableCheckpointing(60000); // 60s Checkpoint Interval",
              language: "java"
            }
          });
        }

      } catch (err: any) {
        parseErrors.push(`Failed to analyze Flink script: ${err.message}`);
      }
    }

    if (input.options.includeOptimizations && nodes.length > 0) {
      suggestions.push({
        icon: "💡",
        title: "Activate RocksDB Incremental Checkpoints",
        detail: "Set state.backend.incremental to true to reduce state snapshot durations during streaming intervals.",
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
    format: "flink",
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
