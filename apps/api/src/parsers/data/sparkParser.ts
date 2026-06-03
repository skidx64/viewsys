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

function getCategory(word: string): NodeCategory {
  const w = word.toLowerCase();
  if (w.includes("s3") || w.includes("hdfs") || w.includes("read") || w.includes("load")) return "source";
  if (w.includes("write") || w.includes("save") || w.includes("sink")) return "sink";
  if (w.includes("map") || w.includes("filter") || w.includes("join") || w.includes("select") || w.includes("group")) return "transform";
  return "compute";
}

export async function runSparkParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Drawsys Apache Spark Specialist Agent. Analyze the uploaded Spark configuration or job files (pyspark scripts, scala files, spark-defaults.conf, etc.).
Return a valid JSON object matching the Drawsys AgentOutput schema:
{
  "nodes": [
    { "id": "spark-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security|source|sink|transform", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "spark-...", "to": "spark-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "SPK-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["spark-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'spark-'.`;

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
        let hasSparkSession = false;
        let hasStreaming = false;
        let hasCheckpoint = false;
        let hasEncryption = false;

        // Extract nodes based on Spark API calls (read, write, sparkSession)
        lines.forEach((line, index) => {
          const lineNum = index + 1;

          if (line.includes("SparkSession.builder") || line.includes("pyspark.sql")) {
            hasSparkSession = true;
            if (!nodes.some(n => n.id === "spark-session")) {
              nodes.push({
                id: "spark-session",
                label: "Spark Session",
                sublabel: "Spark · Execution Context",
                category: "compute",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
            }
          }

          if (line.includes("readStream") || line.includes("writeStream")) {
            hasStreaming = true;
          }

          if (line.includes("checkpointLocation")) {
            hasCheckpoint = true;
          }

          if (line.includes("spark.authenticate") && line.includes("true")) {
            hasEncryption = true;
          }

          // Match spark.read/write operations to nodes
          const readMatch = line.match(/(?:\.read|\.readStream)\.(?:format|parquet|csv|json)\(["']([^"']+)["']/i);
          if (readMatch) {
            const format = readMatch[1];
            const localId = `spark-source-${format.toLowerCase()}`;
            if (!nodes.some(n => n.id === localId)) {
              nodes.push({
                id: localId,
                label: `Spark Ingestion (${format})`,
                sublabel: "Spark · Data Ingest",
                category: "source",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
              edges.push({ from: localId, to: "spark-session", label: "ingests" });
            }
          }

          const writeMatch = line.match(/(?:\.write|\.writeStream)\.(?:format|parquet|csv|json)\(["']([^"']+)["']/i);
          if (writeMatch) {
            const format = writeMatch[1];
            const localId = `spark-sink-${format.toLowerCase()}`;
            if (!nodes.some(n => n.id === localId)) {
              nodes.push({
                id: localId,
                label: `Spark Output (${format})`,
                sublabel: "Spark · Data Write",
                category: "sink",
                suggestedX: 0,
                suggestedY: 0,
                sourceRef: `${file.filename}:${lineNum}`,
              });
              edges.push({ from: "spark-session", to: localId, label: "writes" });
            }
          }

          // --- SPK-001: Plaintext Credentials inside Spark Conf ---
          if (/spark\.hadoop\.fs\.s3a\.(?:access|secret)\.key/i.test(line) && /['"][a-zA-Z0-9+/=]{10,}['"]/i.test(line)) {
            warnings.push({
              ruleId: "SPK-001",
              severity: "critical",
              title: "Plaintext cloud credentials in Spark conf",
              detail: "Spark configuration hardcodes AWS access or secret key credentials. Use IAM Roles or fetch from Vault/AWS Secrets Manager.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["spark-session"],
              fixDiff: {
                before: line,
                after: "  conf.set(\"spark.hadoop.fs.s3a.aws.credentials.provider\", \"org.apache.hadoop.fs.s3a.SimpleAWSCredentialsProvider\")",
                language: "python"
              }
            });
          }

          // --- SPK-003: Unencrypted data transmission configuration ---
          if (line.includes("spark.authenticate") && line.includes("false")) {
            warnings.push({
              ruleId: "SPK-003",
              severity: "high",
              title: "Spark authentication disabled",
              detail: "Spark network authentication is explicitly disabled, allowing unauthorized nodes to join the cluster.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["spark-session"],
              fixDiff: {
                before: line,
                after: line.replace("false", "true"),
                language: "python"
              }
            });
          }
        });

        // --- SPK-002: Missing checkpoint directory for streaming queries ---
        if (hasStreaming && !hasCheckpoint) {
          warnings.push({
            ruleId: "SPK-002",
            severity: "high",
            title: "Streaming query missing checkpoints",
            detail: "Spark writeStream configuration is missing a checkpointLocation. Streaming state cannot recover in case of pod/executor failure.",
            sourceRef: `${file.filename}:1`,
            nodeIds: nodes.filter(n => n.id.startsWith("spark-sink")).map(n => n.id),
            fixDiff: {
              before: ".writeStream",
              after: ".writeStream.option(\"checkpointLocation\", \"/tmp/spark-checkpoint\")",
              language: "python"
            }
          });
        }

      } catch (err: any) {
        parseErrors.push(`Failed to analyze Spark job script: ${err.message}`);
      }
    }

    if (input.options.includeOptimizations && nodes.length > 0) {
      suggestions.push({
        icon: "💡",
        title: "Enable Spark Adaptive Query Execution",
        detail: "Set spark.sql.adaptive.enabled to true to allow Spark to optimize query plans at runtime based on real-time size stats.",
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
    format: "spark",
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
