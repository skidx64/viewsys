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

function getCategory(operatorName: string): NodeCategory {
  const op = operatorName.toLowerCase();
  if (op.includes("sql") || op.includes("dbt") || op.includes("transform")) return "transform";
  if (op.includes("s3") || op.includes("gcs") || op.includes("file") || op.includes("load") || op.includes("copy")) return "storage";
  if (op.includes("postgres") || op.includes("mysql") || op.includes("redshift") || op.includes("snowflake")) return "database";
  if (op.includes("bash") || op.includes("python") || op.includes("docker") || op.includes("kubernetes")) return "compute";
  return "compute";
}

export async function runAirflowParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Drawsys Apache Airflow Specialist Agent. Analyze the uploaded Python DAG files.
Return a valid JSON object matching the Drawsys AgentOutput schema:
{
  "nodes": [
    { "id": "af-task-...", "label": "...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security|container|source|sink|transform", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "af-task-...", "to": "af-task-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "AF-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["af-task-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs. Prefix all node IDs with 'af-task-'.`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response && Array.isArray(response.nodes)) {
        return {
          agentId: input.agentId,
          format: "airflow",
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
      const taskInstances = new Map<string, string>(); // varName -> taskId

      // 1. Extract Task Nodes
      // Look for Airflow Task instantiations: e.g., task_var = SomeOperator(task_id="name", ...)
      const operatorRegex = /(\w+)\s*=\s*(\w+Operator)\(\s*task_id\s*=\s*["']([^"']+)["']/g;
      let match;
      while ((match = operatorRegex.exec(file.content)) !== null) {
        const [, varName, operatorType, taskId] = match;
        const localId = `af-task-${taskId.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;
        taskInstances.set(varName, localId);

        nodes.push({
          id: localId,
          label: taskId,
          sublabel: `Airflow · ${operatorType}`,
          category: getCategory(operatorType),
          suggestedX: 0,
          suggestedY: 0,
          sourceRef: `${file.filename}:${nodes.length + 5}`, // line approximation
        });
      }

      // 2. Extract Task Dependencies (Edges)
      // Look for bitshift dependencies: task1 >> task2 or task1 << task2
      lines.forEach((line) => {
        // e.g. task_a >> task_b
        const bitshiftMatches = [...line.matchAll(/(\w+)\s*>>\s*(\w+)/g)];
        for (const m of bitshiftMatches) {
          const [, fromVar, toVar] = m;
          const fromId = taskInstances.get(fromVar);
          const toId = taskInstances.get(toVar);
          if (fromId && toId) {
            edges.push({ from: fromId, to: toId, label: "triggers" });
          }
        }

        const revBitshiftMatches = [...line.matchAll(/(\w+)\s*<<\s*(\w+)/g)];
        for (const m of revBitshiftMatches) {
          const [, toVar, fromVar] = m;
          const fromId = taskInstances.get(fromVar);
          const toId = taskInstances.get(toVar);
          if (fromId && toId) {
            edges.push({ from: fromId, to: toId, label: "triggers" });
          }
        }

        // Look for method calls: task_a.set_downstream(task_b)
        const downstreamMatches = [...line.matchAll(/(\w+)\.set_downstream\((\w+)\)/g)];
        for (const m of downstreamMatches) {
          const [, fromVar, toVar] = m;
          const fromId = taskInstances.get(fromVar);
          const toId = taskInstances.get(toVar);
          if (fromId && toId) {
            edges.push({ from: fromId, to: toId, label: "triggers" });
          }
        }

        const upstreamMatches = [...line.matchAll(/(\w+)\.set_upstream\((\w+)\)/g)];
        for (const m of upstreamMatches) {
          const [, toVar, fromVar] = m;
          const fromId = taskInstances.get(fromVar);
          const toId = taskInstances.get(toVar);
          if (fromId && toId) {
            edges.push({ from: fromId, to: toId, label: "triggers" });
          }
        }
      });

      // 3. Security Compliance Checks
      let inDefaultArgs = false;
      let hasRetries = false;
      let hasEmailOnFailure = false;

      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // Check if we are inside default_args definition
        if (line.includes("default_args") && line.includes("=")) {
          inDefaultArgs = true;
        }
        if (inDefaultArgs && line.includes("}")) {
          inDefaultArgs = false;
        }

        if (inDefaultArgs) {
          if (line.includes("retries")) hasRetries = true;
          if (line.includes("email_on_failure")) hasEmailOnFailure = true;
        }

        // --- AF-001: Plaintext Connection Secrets ---
        if (/password\s*=\s*['"][^'"]+['"]/i.test(line) || /conn_id\s*=\s*['"]\w+:[^'"]+['"]/i.test(line)) {
          warnings.push({
            ruleId: "AF-001",
            severity: "critical",
            title: "Plaintext database credential in task",
            detail: "Task block contains raw password or credential string. Utilize Airflow Connection Vault or environment variables.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: nodes.map(n => n.id),
            fixDiff: {
              before: line,
              after: line.replace(/=\s*['"].+['"]/i, "= os.environ.get('AIRFLOW_CONN_PASS')"),
              language: "python"
            }
          });
        }

        // --- AF-002: Overly broad shell task (sudo/root) ---
        if (/bash_command\s*=\s*['"].*(sudo|root).*['"]/i.test(line)) {
          const bashNode = nodes.find(n => n.sublabel.includes("BashOperator"));
          warnings.push({
            ruleId: "AF-002",
            severity: "high",
            title: "Elevated shell task privileges",
            detail: "BashOperator runs command with root/sudo permissions, increasing container escape risk.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: bashNode ? [bashNode.id] : [],
            fixDiff: {
              before: line,
              after: line.replace(/sudo\s+/g, ""),
              language: "python"
            }
          });
        }
      });

      // --- AF-003: Missing retries / SLA limits ---
      if (!hasRetries || !hasEmailOnFailure) {
        warnings.push({
          ruleId: "AF-003",
          severity: "low",
          title: "Missing failure notifications/retries",
          detail: "Airflow DAG default_args is missing retries or email_on_failure configurations, leaving job failures unnotified.",
          sourceRef: `${file.filename}:1`,
          nodeIds: [],
          fixDiff: {
            before: "default_args = {",
            after: "default_args = {\n    'retries': 3,\n    'email_on_failure': True,",
            language: "python"
          }
        });
      }

    } catch (err: any) {
      parseErrors.push(`Failed to analyze Airflow DAG: ${err.message}`);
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
      title: "Use Dynamic DAGs Taskflow",
      detail: "Refactor standard PythonOperators to use @task decorator syntax to simplify XCom data bindings.",
      category: "performance",
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "airflow",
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
