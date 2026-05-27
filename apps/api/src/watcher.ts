import fs from "fs";
import path from "path";
import { Response } from "express";
import { orchestrate } from "./orchestrator";
import { runTerraformAgent } from "./agents/terraformAgent";
import { runKubernetesAgent } from "./agents/kubernetesAgent";
import { runDockerAgent } from "./agents/dockerAgent";
import { runCloudFormationAgent } from "./agents/cloudformationAgent";
import { runPulumiAgent } from "./agents/pulumiAgent";
import { runCDKAgent } from "./agents/cdkAgent";
import { runAnsibleAgent } from "./agents/ansibleAgent";
import { runHelmAgent } from "./agents/helmAgent";
import { runAirflowAgent } from "./agents/airflowAgent";
import { runDBTAgent } from "./agents/dbtAgent";
import { runSparkAgent } from "./agents/sparkAgent";
import { runGlueAgent } from "./agents/glueAgent";
import { runFlinkAgent } from "./agents/flinkAgent";
import { getCacheKey, getCachedOutput, setCachedOutput } from "./cache";
import { synthesize } from "./synthesis";
import { AgentOutput } from "@topos/shared";

let sseClients: Response[] = [];
let watchDebounceTimer: NodeJS.Timeout | null = null;

export function registerSseClient(res: Response) {
  sseClients.push(res);
  console.log(`SSE Watcher: Client connected. Total: ${sseClients.length}`);
}

export function removeSseClient(res: Response) {
  sseClients = sseClients.filter(c => c !== res);
  console.log(`SSE Watcher: Client disconnected. Total: ${sseClients.length}`);
}

async function performDirAnalysisAndBroadcast(dirPath: string) {
  try {
    const filenames = fs.readdirSync(dirPath).filter(f => {
      const ext = f.split(".").pop()?.toLowerCase();
      return ["tf", "yaml", "yml", "ts", "js", "py", "sql", "scala", "java"].includes(ext || "");
    });

    const files = filenames.map(filename => {
      const content = fs.readFileSync(path.join(dirPath, filename), "utf-8");
      return { filename, content, format: "auto" };
    });

    if (files.length === 0) return;

    const startTime = Date.now();
    const plan = orchestrate(files);
    const agentPromises = plan.routes.map(async (route) => {
      const agentInput = {
        agentId: route.agentId,
        format: route.format,
        files: route.files,
        options: { maxNodes: 20, minSeverity: "low" as any, includeOptimizations: true },
        sessionId: "watch-session",
      };

      const cacheKey = getCacheKey(route.agentId, route.files);
      const cached = getCachedOutput(cacheKey);
      if (cached) {
        return cached;
      }

      let output: AgentOutput;
      if (route.agentId === "terraform-agent-v1") output = await runTerraformAgent(agentInput);
      else if (route.agentId === "kubernetes-agent") output = await runKubernetesAgent(agentInput);
      else if (route.agentId === "docker-compose-agent") output = await runDockerAgent(agentInput);
      else if (route.agentId === "cloudformation-agent") output = await runCloudFormationAgent(agentInput);
      else if (route.agentId === "pulumi-agent-v1") output = await runPulumiAgent(agentInput);
      else if (route.agentId === "cdk-agent-v1") output = await runCDKAgent(agentInput);
      else if (route.agentId === "ansible-agent-v1") output = await runAnsibleAgent(agentInput);
      else if (route.agentId === "helm-agent-v1") output = await runHelmAgent(agentInput);
      else if (route.agentId === "airflow-agent-v1") output = await runAirflowAgent(agentInput);
      else if (route.agentId === "dbt-agent-v1") output = await runDBTAgent(agentInput);
      else if (route.agentId === "spark-agent-v1") output = await runSparkAgent(agentInput);
      else if (route.agentId === "glue-agent-v1") output = await runGlueAgent(agentInput);
      else if (route.agentId === "flink-agent-v1") output = await runFlinkAgent(agentInput);
      else throw new Error(`Agent ${route.agentId} not implemented`);

      setCachedOutput(cacheKey, output);
      return output;
    });

    const agentOutputs: AgentOutput[] = await Promise.all(agentPromises);
    const overallDurationMs = Date.now() - startTime;
    const rulesFile = files.find(f => f.filename === "topos-rules.yaml" || f.filename === "topos-rules.yml");
    const customRulesYaml = rulesFile?.content;
    const diagramData = synthesize(agentOutputs, filenames, overallDurationMs, customRulesYaml);

    // Broadcast to SSE clients
    const payload = JSON.stringify({ type: "update", data: diagramData });
    sseClients.forEach(client => {
      client.write(`data: ${payload}\n\n`);
    });
    console.log(`SSE Watcher: Broadcasted updated diagram to ${sseClients.length} clients.`);
  } catch (err: any) {
    console.error("SSE Watcher: Auto-reanalysis failed:", err.message);
  }
}

/**
 * Sets up a file system watcher for a directory.
 */
export function setupWatcher(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    console.warn(`SSE Watcher: Directory ${dirPath} does not exist. Watcher skipped.`);
    return;
  }

  console.log(`SSE Watcher: Watching directory ${dirPath} for modifications...`);
  
  fs.watch(dirPath, { recursive: false }, (eventType, filename) => {
    if (!filename) return;
    const ext = filename.split(".").pop()?.toLowerCase();
    if (!["tf", "yaml", "yml", "ts", "js", "py", "sql", "scala", "java"].includes(ext || "")) return;

    console.log(`SSE Watcher: Detected ${eventType} on ${filename}. Debouncing re-analysis...`);
    
    if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
    watchDebounceTimer = setTimeout(() => {
      performDirAnalysisAndBroadcast(dirPath);
    }, 800); // 800ms debounce
  });
}
