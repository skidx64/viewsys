import fs from "fs";
import path from "path";
import { Response } from "express";
import { orchestrate } from "./orchestrator";
import { runTerraformParser } from "./parsers/infrastructure/terraformParser";
import { runKubernetesParser } from "./parsers/infrastructure/kubernetesParser";
import { runDockerParser } from "./parsers/infrastructure/dockerParser";
import { runCloudFormationParser } from "./parsers/infrastructure/cloudformationParser";
import { runPulumiParser } from "./parsers/infrastructure/pulumiParser";
import { runCDKParser } from "./parsers/infrastructure/cdkParser";
import { runAnsibleParser } from "./parsers/infrastructure/ansibleParser";
import { runHelmParser } from "./parsers/infrastructure/helmParser";
import { runAirflowParser } from "./parsers/data/airflowParser";
import { runDBTParser } from "./parsers/data/dbtParser";
import { runSparkParser } from "./parsers/data/sparkParser";
import { runGlueParser } from "./parsers/data/glueParser";
import { runFlinkParser } from "./parsers/data/flinkParser";
import { getCacheKey, getCachedOutput, setCachedOutput } from "./cache";
import { synthesize } from "./synthesis";
import { AgentOutput } from "@drawsys/shared";

let sseClients: Response[] = [];
let watchDebounceTimer: NodeJS.Timeout | null = null;

export function registerSseClient(res: Response, options: any = {}) {
  (res as any).drawsysOptions = options;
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
    
    // Read options from first active SSE client to inherit key and mode configurations
    const activeClient = sseClients[0] as any;
    const clientOptions = activeClient?.drawsysOptions || {};

    const agentPromises = plan.routes.map(async (route) => {
      const agentInput = {
        agentId: route.agentId,
        format: route.format,
        files: route.files,
        options: {
          maxNodes: 20,
          minSeverity: "low" as any,
          includeOptimizations: true,
          drawsysMode: clientOptions.drawsysMode || "regular",
          geminiKey: clientOptions.geminiKey,
          anthropicKey: clientOptions.anthropicKey,
        },
        sessionId: "watch-session",
      };

      const cacheKey = getCacheKey(route.agentId, route.files, clientOptions.drawsysMode || "regular");
      const cached = getCachedOutput(cacheKey);
      if (cached) {
        return cached;
      }

      let output: AgentOutput;
      if (route.agentId === "terraform-agent-v1") output = await runTerraformParser(agentInput);
      else if (route.agentId === "kubernetes-agent") output = await runKubernetesParser(agentInput);
      else if (route.agentId === "docker-compose-agent") output = await runDockerParser(agentInput);
      else if (route.agentId === "cloudformation-agent") output = await runCloudFormationParser(agentInput);
      else if (route.agentId === "pulumi-agent-v1") output = await runPulumiParser(agentInput);
      else if (route.agentId === "cdk-agent-v1") output = await runCDKParser(agentInput);
      else if (route.agentId === "ansible-agent-v1") output = await runAnsibleParser(agentInput);
      else if (route.agentId === "helm-agent-v1") output = await runHelmParser(agentInput);
      else if (route.agentId === "airflow-agent-v1") output = await runAirflowParser(agentInput);
      else if (route.agentId === "dbt-agent-v1") output = await runDBTParser(agentInput);
      else if (route.agentId === "spark-agent-v1") output = await runSparkParser(agentInput);
      else if (route.agentId === "glue-agent-v1") output = await runGlueParser(agentInput);
      else if (route.agentId === "flink-agent-v1") output = await runFlinkParser(agentInput);
      else throw new Error(`Agent ${route.agentId} not implemented`);

      setCachedOutput(cacheKey, output);
      return output;
    });

    const agentOutputs: AgentOutput[] = await Promise.all(agentPromises);
    const overallDurationMs = Date.now() - startTime;
    const rulesFile = files.find(f => f.filename === "drawsys-rules.yaml" || f.filename === "drawsys-rules.yml");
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

const watchedDirs = new Set<string>();

/**
 * Sets up a file system watcher for a directory.
 */
export function setupWatcher(dirPath: string) {
  const resolved = path.resolve(dirPath);
  if (watchedDirs.has(resolved)) {
    return; // Already watching this directory
  }
  if (!fs.existsSync(resolved)) {
    console.warn(`SSE Watcher: Directory ${resolved} does not exist. Watcher skipped.`);
    return;
  }

  watchedDirs.add(resolved);
  console.log(`SSE Watcher: Watching directory ${resolved} for modifications...`);
  
  fs.watch(resolved, { recursive: false }, (eventType, filename) => {
    if (!filename) return;
    const ext = filename.split(".").pop()?.toLowerCase();
    if (!["tf", "yaml", "yml", "ts", "js", "py", "sql", "scala", "java"].includes(ext || "")) return;

    console.log(`SSE Watcher: Detected ${eventType} on ${filename} inside ${resolved}. Debouncing re-analysis...`);
    
    if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
    watchDebounceTimer = setTimeout(() => {
      performDirAnalysisAndBroadcast(resolved);
    }, 800); // 800ms debounce
  });
}
