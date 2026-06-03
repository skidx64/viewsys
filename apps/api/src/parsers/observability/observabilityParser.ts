import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@drawsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runObservabilityParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Drawsys Observability Specialist Parser. Analyze the uploaded logging, monitoring, and alerting files.

Identify:
1. Logging framework: Winston, Pino, Bunyan, Morgan, Log4j, SLF4J, Python logging, Logback, Serilog.
2. Log levels used (DEBUG/INFO/WARN/ERROR/FATAL) and structured vs unstructured logging.
3. Log transports/destinations: Console, File, CloudWatch, ELK, Datadog, Splunk, Loki.
4. Metrics/APM: Prometheus client, StatsD, Datadog APM, New Relic, OpenTelemetry, Jaeger.
5. Alerting: PagerDuty, Opsgenie, Slack webhooks, CloudWatch Alarms, Grafana alerts.
6. Health check endpoints: /health, /ready, /live, /status.
7. Distributed tracing: OpenTelemetry, Jaeger, Zipkin, X-Ray, trace IDs in logs.

Return a valid JSON object matching the Drawsys schema. Prefix all node IDs with 'obs-'.
Create descriptive sublabels like "Winston | JSON structured | CloudWatch transport".`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response) {
        nodes = response.nodes || [];
        edges = response.edges || [];
        warnings = response.warnings || [];
        suggestions = response.suggestions || [];
      }
    } catch (err: any) {
      parseErrors.push(`LLM analysis failed: ${err.message}. Falling back to default.`);
    }
  }

  // ─── Enhanced Offline Rule Engine ───────────────────────────────────
  if (nodes.length === 0) {

    const allContent = input.files.map(f => f.content).join("\n");

    // ── Logging Framework Detection ──
    let logFramework = "";
    let logFormat = "Unstructured";
    if (allContent.includes("winston") || allContent.includes("createLogger")) { logFramework = "Winston"; }
    else if (allContent.includes("pino") || allContent.includes("pino(")) { logFramework = "Pino"; logFormat = "JSON structured"; }
    else if (allContent.includes("bunyan")) { logFramework = "Bunyan"; logFormat = "JSON structured"; }
    else if (allContent.includes("morgan")) { logFramework = "Morgan"; logFormat = "HTTP request logging"; }
    else if (allContent.includes("log4j") || allContent.includes("Log4j")) { logFramework = "Log4j"; }
    else if (allContent.includes("slf4j") || allContent.includes("LoggerFactory")) { logFramework = "SLF4J"; }
    else if (allContent.includes("logback")) { logFramework = "Logback"; }
    else if (allContent.includes("logging.getLogger") || allContent.includes("import logging")) { logFramework = "Python logging"; }
    else if (allContent.includes("Serilog")) { logFramework = "Serilog"; logFormat = ".NET structured"; }

    // Check for JSON/structured logging
    if (allContent.includes("json()") || allContent.includes("format.json") || allContent.includes("json: true") || allContent.includes("JSON.stringify")) {
      logFormat = "JSON structured";
    }

    // ── Transport/Destination Detection ──
    const transports: string[] = [];
    if (allContent.includes("Console") || allContent.includes("console")) transports.push("Console");
    if (allContent.includes("File") || allContent.includes("file") && allContent.includes("transport")) transports.push("File");
    if (allContent.includes("CloudWatch") || allContent.includes("cloudwatch")) transports.push("CloudWatch");
    if (allContent.includes("elasticsearch") || allContent.includes("elastic") || allContent.includes("logstash")) transports.push("ELK Stack");
    if (allContent.includes("datadog") || allContent.includes("Datadog")) transports.push("Datadog");
    if (allContent.includes("splunk")) transports.push("Splunk");
    if (allContent.includes("loki") || allContent.includes("grafana-loki")) transports.push("Loki");
    if (allContent.includes("sentry") || allContent.includes("Sentry")) transports.push("Sentry");

    // ── Metrics/APM Detection ──
    let metricsProvider = "";
    if (allContent.includes("prometheus") || allContent.includes("prom-client") || allContent.includes("Counter(") || allContent.includes("Histogram(")) metricsProvider = "Prometheus";
    else if (allContent.includes("statsd") || allContent.includes("StatsD")) metricsProvider = "StatsD";
    else if (allContent.includes("datadog") && allContent.includes("metrics")) metricsProvider = "Datadog APM";
    else if (allContent.includes("newrelic") || allContent.includes("new-relic")) metricsProvider = "New Relic";
    else if (allContent.includes("opentelemetry") || allContent.includes("@opentelemetry")) metricsProvider = "OpenTelemetry";

    // ── Tracing Detection ──
    let tracingProvider = "";
    if (allContent.includes("opentelemetry") || allContent.includes("trace") && allContent.includes("span")) tracingProvider = "OpenTelemetry";
    else if (allContent.includes("jaeger") || allContent.includes("Jaeger")) tracingProvider = "Jaeger";
    else if (allContent.includes("zipkin")) tracingProvider = "Zipkin";
    else if (allContent.includes("x-ray") || allContent.includes("aws-xray")) tracingProvider = "AWS X-Ray";

    // ── Health Check Detection ──
    let hasHealthCheck = false;
    if (allContent.includes("/health") || allContent.includes("/ready") || allContent.includes("/live") || allContent.includes("/status")) {
      hasHealthCheck = true;
    }

    // ── Alerting Detection ──
    let alertProvider = "";
    if (allContent.includes("pagerduty") || allContent.includes("PagerDuty")) alertProvider = "PagerDuty";
    else if (allContent.includes("opsgenie")) alertProvider = "Opsgenie";
    else if (allContent.includes("webhook") && allContent.includes("slack")) alertProvider = "Slack Webhook";
    else if (allContent.includes("CloudWatch") && allContent.includes("Alarm")) alertProvider = "CloudWatch Alarms";

    // ── Create Nodes ──
    const logSublabel = logFramework ? `${logFramework} | ${logFormat}` : "Console output only";
    nodes.push({
      id: "obs-logger",
      label: logFramework || "Application Logger",
      sublabel: logSublabel,
      category: "monitor",
      suggestedX: 0, suggestedY: 0,
      sourceRef: "logger.ts:1"
    });

    // Transport nodes
    if (transports.length > 0) {
      transports.slice(0, 4).forEach((transport, i) => {
        const transportId = `obs-transport-${i}`;
        nodes.push({ id: transportId, label: `${transport} Transport`, sublabel: `Log destination: ${transport}`, category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "logger.ts:10" });
        edges.push({ from: "obs-logger", to: transportId, label: "writes" });
      });
    } else {
      nodes.push({ id: "obs-console", label: "Console Transport", sublabel: "Direct stdout output", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "logger.ts:10" });
      edges.push({ from: "obs-logger", to: "obs-console", label: "writes" });
    }

    // Metrics node
    if (metricsProvider) {
      nodes.push({ id: "obs-metrics", label: metricsProvider, sublabel: `Application Performance Metrics`, category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "metrics.ts:1" });
      edges.push({ from: "obs-logger", to: "obs-metrics", label: "reports" });
    }

    // Tracing node
    if (tracingProvider) {
      nodes.push({ id: "obs-tracing", label: tracingProvider, sublabel: "Distributed Tracing", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "tracing.ts:1" });
      edges.push({ from: "obs-logger", to: "obs-tracing", label: "correlates" });
    }

    // Health check node
    if (hasHealthCheck) {
      nodes.push({ id: "obs-health", label: "Health Check", sublabel: "/health endpoint for liveness/readiness", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "health.ts:1" });
    }

    // Alerting node
    if (alertProvider) {
      nodes.push({ id: "obs-alerts", label: alertProvider, sublabel: "Incident alerting", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "alerts:1" });
      if (metricsProvider) {
        edges.push({ from: "obs-metrics", to: "obs-alerts", label: "triggers" });
      }
    }

    // ── Security and Quality Rules ──
    for (const file of input.files) {
      const content = file.content;
      const lines = content.split("\n");

      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // OBS-001: Console log in production code
        if (line.includes("console.log(") && !file.filename.includes("test") && !file.filename.includes("spec") && !file.filename.includes("debug")) {
          warnings.push({ ruleId: "OBS-001", severity: "low", title: "Use of raw console.log statement", detail: "Console statements bypass structured logging levels and lack timestamps, correlation IDs, and log-level filtering. Use a structured logger instead.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["obs-logger"] });
        }

        // OBS-002: Logging secrets
        if (/log(ger)?\..*(password|secret|key|token|credential)/i.test(line) && !line.trimStart().startsWith("//") && !line.trimStart().startsWith("#")) {
          warnings.push({ ruleId: "OBS-002", severity: "critical", title: "Logger may log sensitive credentials", detail: "Logger instruction prints variables containing passwords, secrets, keys, or tokens. This leaks credentials to log storage systems and violates compliance requirements.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["obs-logger"] });
        }

        // OBS-003: Error swallowing (empty catch blocks)
        if (/catch\s*\([^)]*\)\s*\{\s*\}/.test(line) || /except.*:\s*pass/.test(line)) {
          warnings.push({ ruleId: "OBS-003", severity: "medium", title: "Silent error swallowing detected", detail: "Empty catch/except block silently discards errors. At minimum, log the error for debugging and incident response.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["obs-logger"] });
        }

        // OBS-004: Stack trace in production logs
        if (line.includes("console.error(") && line.includes("stack") && !file.filename.includes("test")) {
          warnings.push({ ruleId: "OBS-004", severity: "low", title: "Stack trace logging in production", detail: "Full stack traces in production logs can expose internal file structure. Consider structured error logging with sanitized details.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["obs-logger"] });
        }
      });
    }

    // ── Suggestions ──
    if (input.options.includeOptimizations) {
      if (!logFramework) {
        suggestions.push({ icon: "📋", title: "Adopt a structured logging library", detail: "No structured logging framework detected. Adopt Winston (Node.js), Pino (high-performance), or Python logging with JSON formatters for production-grade log management.", category: "observability" });
      }
      if (!metricsProvider) {
        suggestions.push({ icon: "📊", title: "Add application metrics collection", detail: "No metrics/APM library detected. Add Prometheus client, OpenTelemetry, or Datadog to track request latency, error rates, and resource utilization.", category: "observability" });
      }
      if (!tracingProvider) {
        suggestions.push({ icon: "🔍", title: "Enable distributed tracing", detail: "No tracing library detected. Add OpenTelemetry or Jaeger to trace requests across services and identify performance bottlenecks.", category: "observability" });
      }
      if (!hasHealthCheck) {
        suggestions.push({ icon: "💓", title: "Add health check endpoint", detail: "No /health or /ready endpoint detected. Kubernetes and load balancers require these for liveness and readiness probes.", category: "reliability" });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "observability",
    nodes,
    edges,
    warnings,
    suggestions,
    metadata: {
      confidence: provider ? 0.95 : 0.85,
      parseErrors,
      truncated: false,
      durationMs
    }
  };
}
