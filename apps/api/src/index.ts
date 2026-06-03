import express, { Request, Response } from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import { DiagramData, AgentSummary, AgentOutput } from "@drawsys/shared";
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
import { runRequestFlowParser } from "./parsers/networking/requestFlowParser";
import { runFrontendParser } from "./parsers/frontend/frontendParser";
import { runCICDParser } from "./parsers/cicd/cicdParser";
import { runTestingParser } from "./parsers/testing/testingParser";
import { runObservabilityParser } from "./parsers/observability/observabilityParser";
import { runIntegrationsParser } from "./parsers/integrations/integrationsParser";
import { runDocumentationParser } from "./parsers/documentation/documentationParser";
import { getCacheKey, getCachedOutput, setCachedOutput } from "./cache";
import { synthesize } from "./synthesis";
import { applyRemediation } from "./remediator";
import { registerSseClient, removeSseClient, setupWatcher } from "./watcher";

const app = express();
const PORT = process.env.PORT || 3001;

async function performAnalysis(files: any[], options: any = {}) {
  const startTime = Date.now();
  const plan = orchestrate(files, options);

  if (plan.routes.length === 0) {
    return {
      title: "No Supported Components Found",
      fileType: "mixed" as any,
      diagramType: "mixed" as any,
      nodes: [],
      edges: [],
      warnings: [],
      suggestions: [],
      agents: [],
      metadata: {
        sourceFiles: files.map((f: any) => f.filename),
        totalResources: 0,
        cloudProvider: "on-prem" as any,
        analysisVersion: "1.0.0",
        durationMs: Date.now() - startTime,
        partialResults: false,
      },
    };
  }

  const agentPromises = plan.routes.map(async (route) => {
    const agentOptions = {
      maxNodes: options.maxNodes ?? 14,
      minSeverity: options.minSeverity ?? "low",
      includeOptimizations: options.includeOptimizations ?? true,
      drawsysMode: options.drawsysMode ?? "regular",
      geminiKey: options.geminiKey,
      anthropicKey: options.anthropicKey,
    };
    const agentInput = {
      agentId: route.agentId,
      format: route.format,
      files: route.files,
      options: agentOptions,
      sessionId: "session-" + Math.random().toString(36).substring(7),
    };

    const cacheKey = getCacheKey(route.agentId, route.files, options.drawsysMode);
    const cached = getCachedOutput(cacheKey);
    if (cached) {
      console.log(`Cache HIT: Reusing cached analysis for ${route.agentId}`);
      return cached;
    }

    console.log(`Cache MISS: Running analysis for ${route.agentId}`);
    let output: AgentOutput;
    if (route.agentId === "terraform-agent-v1") {
      output = await runTerraformParser(agentInput);
    } else if (route.agentId === "kubernetes-agent") {
      output = await runKubernetesParser(agentInput);
    } else if (route.agentId === "docker-compose-agent") {
      output = await runDockerParser(agentInput);
    } else if (route.agentId === "cloudformation-agent") {
      output = await runCloudFormationParser(agentInput);
    } else if (route.agentId === "pulumi-agent-v1") {
      output = await runPulumiParser(agentInput);
    } else if (route.agentId === "cdk-agent-v1") {
      output = await runCDKParser(agentInput);
    } else if (route.agentId === "ansible-agent-v1") {
      output = await runAnsibleParser(agentInput);
    } else if (route.agentId === "helm-agent-v1") {
      output = await runHelmParser(agentInput);
    } else if (route.agentId === "airflow-agent-v1") {
      output = await runAirflowParser(agentInput);
    } else if (route.agentId === "dbt-agent-v1") {
      output = await runDBTParser(agentInput);
    } else if (route.agentId === "spark-agent-v1") {
      output = await runSparkParser(agentInput);
    } else if (route.agentId === "glue-agent-v1") {
      output = await runGlueParser(agentInput);
    } else if (route.agentId === "flink-agent-v1") {
      output = await runFlinkParser(agentInput);
    } else if (route.agentId === "request-flow-agent") {
      output = await runRequestFlowParser(agentInput);
    } else if (route.agentId === "frontend-parser-v1") {
      output = await runFrontendParser(agentInput);
    } else if (route.agentId === "cicd-parser-v1") {
      output = await runCICDParser(agentInput);
    } else if (route.agentId === "testing-parser-v1") {
      output = await runTestingParser(agentInput);
    } else if (route.agentId === "observability-parser-v1") {
      output = await runObservabilityParser(agentInput);
    } else if (route.agentId === "integrations-parser-v1") {
      output = await runIntegrationsParser(agentInput);
    } else if (route.agentId === "documentation-parser-v1") {
      output = await runDocumentationParser(agentInput);
    } else {
      throw new Error(`Agent ${route.agentId} not implemented`);
    }

    setCachedOutput(cacheKey, output);
    return output;
  });

  const agentOutputs: AgentOutput[] = await Promise.all(agentPromises);
  const overallDurationMs = Date.now() - startTime;
  const rulesFile = files.find((f: any) => f.filename === "drawsys-rules.yaml" || f.filename === "drawsys-rules.yml");
  const customRulesYaml = rulesFile?.content;
  const sourceFiles = files.map((f: any) => f.filename);
  
  const diagramData = synthesize(agentOutputs, sourceFiles, overallDurationMs, customRulesYaml);
  diagramData.metadata.analysisMode = options.drawsysMode ?? "regular";
  const agenticWarnings: string[] = [];
  agentOutputs.forEach((output) => {
    if (options.drawsysMode === "agentic" && output.metadata.confidence < 0.9) {
      const details = output.metadata.parseErrors && output.metadata.parseErrors.length > 0
        ? `: ${output.metadata.parseErrors.join("; ")}`
        : " (missing keys or API failure)";
      agenticWarnings.push(`Agent ${output.agentId} fell back to regular parsing${details}`);
    }
  });
  if (agenticWarnings.length > 0) {
    diagramData.metadata.agenticWarnings = agenticWarnings;
  }
  return diagramData;
}

app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// --- Health Check ---
app.get("/v1/health", (req: Request, res: Response) => {
  res.json({ status: "ok", version: "1.0.0", agents: 1 });
});

// --- Get Registered Agents ---
app.get("/v1/agents", (req: Request, res: Response) => {
  res.json({
    agents: [
      {
        id: "terraform-agent-v1",
        format: "terraform",
        status: "active",
        phase: 1,
        ruleCount: 20,
        description: "Terraform HCL — AWS, GCP, Azure",
      },
      {
        id: "kubernetes-agent",
        format: "kubernetes",
        status: "active",
        phase: 2,
        ruleCount: 10,
        description: "Kubernetes YAML Manifests",
      },
      {
        id: "docker-compose-agent",
        format: "docker-compose",
        status: "active",
        phase: 2,
        ruleCount: 6,
        description: "Docker Compose Configuration",
      },
      {
        id: "cloudformation-agent",
        format: "cloudformation",
        status: "active",
        phase: 2,
        ruleCount: 5,
        description: "AWS CloudFormation Templates",
      },
      {
        id: "pulumi-agent-v1",
        format: "pulumi",
        status: "active",
        phase: 3,
        ruleCount: 4,
        description: "Pulumi TypeScript Configs",
      },
      {
        id: "cdk-agent-v1",
        format: "cdk",
        status: "active",
        phase: 3,
        ruleCount: 5,
        description: "AWS CDK TypeScript Code",
      },
      {
        id: "ansible-agent-v1",
        format: "ansible",
        status: "active",
        phase: 3,
        ruleCount: 5,
        description: "Ansible Playbook Tasks",
      },
      {
        id: "helm-agent-v1",
        format: "helm",
        status: "active",
        phase: 3,
        ruleCount: 5,
        description: "Helm Charts and Values templates",
      },
      {
        id: "airflow-agent-v1",
        format: "airflow",
        status: "active",
        phase: 4,
        ruleCount: 3,
        description: "Airflow DAG python pipelines",
      },
      {
        id: "dbt-agent-v1",
        format: "dbt",
        status: "active",
        phase: 4,
        ruleCount: 2,
        description: "dbt SQL/YAML model lineage",
      },
      {
        id: "spark-agent-v1",
        format: "spark",
        status: "active",
        phase: 5,
        ruleCount: 3,
        description: "Apache Spark Scala/Python Jobs",
      },
      {
        id: "glue-agent-v1",
        format: "glue",
        status: "active",
        phase: 5,
        ruleCount: 3,
        description: "AWS Glue Serverless ETL Jobs",
      },
      {
        id: "flink-agent-v1",
        format: "flink",
        status: "active",
        phase: 5,
        ruleCount: 3,
        description: "Apache Flink Stream processing",
      },
      {
        id: "request-flow-agent",
        format: "request-flow",
        status: "active",
        phase: 6,
        ruleCount: 12,
        description: "Application startup boot and request handling flow scanner",
      },
    ],
  });
});

// --- Get Demos List ---
app.get("/v1/demos", (req: Request, res: Response) => {
  res.json([
    {
      key: "aws-prod",
      title: "AWS Production Stack",
      format: "terraform",
      description: "VPC, ALB, EC2 ASG, RDS, ElastiCache, S3, CloudWatch",
    },
    {
      key: "sample-dag",
      title: "Sample ETL Data Pipeline",
      format: "airflow",
      description: "Airflow tasks & dbt SQL models representing an ETL chain",
    },
    {
      key: "laravel",
      title: "Laravel Request Flow",
      format: "laravel",
      description: "Laravel application boot sequence and middleware request pipeline",
    },
    {
      key: "express",
      title: "Express.js Request Flow",
      format: "express",
      description: "Express.js app initialization, global middleware stack, and router flow",
    },
    {
      key: "django",
      title: "Django Request Flow",
      format: "django",
      description: "Django WSGI server request lifecycle, middleware, and settings audit",
    },
    {
      key: "springboot",
      title: "Spring Boot Request Flow",
      format: "springboot",
      description: "Spring Boot context bootstrapping, security filter chains, and controllers",
    },
    {
      key: "nestjs",
      title: "NestJS Request Flow",
      format: "nestjs",
      description: "NestJS dependency injection module compilation and lifecycle guards",
    },
    {
      key: "rails",
      title: "Ruby on Rails Request Flow",
      format: "rails",
      description: "Ruby on Rails environment load, Rack middleware stack, and ActionDispatch routing",
    },
  ]);
});

// --- Get Demo DiagramData ---
app.get("/v1/demos/:key", async (req: Request, res: Response) => {
  const { key } = req.params;
  
  let demoDir = path.join(__dirname, "demos", key);
  if (!fs.existsSync(demoDir)) {
    demoDir = path.join(__dirname, "..", "src", "demos", key);
  }
  if (!fs.existsSync(demoDir)) {
    demoDir = path.resolve(process.cwd(), "apps/api/src/demos", key);
  }

  if (!fs.existsSync(demoDir)) {
    return res.status(404).json({ error: `Demo data for ${key} not found on disk.` });
  }

  try {
    const files = fs.readdirSync(demoDir).map((filename) => {
      const filePath = path.join(demoDir, filename);
      const content = fs.readFileSync(filePath, "utf-8");
      return {
        filename,
        content,
        format: "auto",
      };
    });

    const diagramData = await performAnalysis(files, {
      maxNodes: 20,
      minSeverity: "low",
      includeOptimizations: true,
    });

    if (key === "aws-prod") diagramData.title = "AWS Production Stack";
    else if (key === "sample-dag") diagramData.title = "Sample ETL Data Pipeline";
    else if (key === "laravel") diagramData.title = "Laravel Request Flow";
    else if (key === "express") diagramData.title = "Express.js Request Flow";
    else if (key === "django") diagramData.title = "Django Request Flow";
    else if (key === "springboot") diagramData.title = "Spring Boot Request Flow";
    else if (key === "nestjs") diagramData.title = "NestJS Request Flow";
    else if (key === "rails") diagramData.title = "Ruby on Rails Request Flow";
    res.json(diagramData);
  } catch (error: any) {
    console.error(`Error generating demo ${key}:`, error);
    res.status(500).json({
      error: "DEMO_GENERATION_FAILED",
      message: error.message || "An error occurred during demo analysis.",
    });
  }
});

// --- Analyze files ---
app.post("/v1/analyze", async (req: Request, res: Response) => {
  const { files, options = {} } = req.body;

  if (!files || !Array.isArray(files) || files.length === 0) {
    return res.status(400).json({
      success: false,
      error: "MISSING_FILES",
      message: "No files provided for analysis.",
    });
  }

  try {
    const drawsysMode = (req.headers["x-drawsys-mode"] || options.drawsysMode || "regular") as "regular" | "agentic";
    const geminiKey = (req.headers["x-gemini-key"] || options.geminiKey || process.env.GEMINI_API_KEY) as string | undefined;
    const anthropicKey = (req.headers["x-anthropic-key"] || options.anthropicKey || process.env.ANTHROPIC_API_KEY) as string | undefined;

    const diagramData = await performAnalysis(files, {
      ...options,
      drawsysMode,
      geminiKey,
      anthropicKey,
    });

    res.json({
      success: true,
      data: diagramData,
      agents: diagramData.agents,
      durationMs: diagramData.metadata.durationMs,
    });
  } catch (error: any) {
    console.error("Analysis pipeline error:", error);
    res.status(500).json({
      success: false,
      error: "ANALYSIS_FAILED",
      message: error.message || "An unexpected error occurred during analysis.",
    });
  }
});

// --- Apply Code Fix Remediation ---
app.post("/v1/remediate", (req: Request, res: Response) => {
  const { filePath, lineNum, targetContent, replacementContent, demoKey } = req.body;

  if (!filePath || !lineNum || !replacementContent) {
    return res.status(400).json({
      success: false,
      error: "INVALID_PARAMETERS",
      message: "Missing required parameters: filePath, lineNum, or replacementContent.",
    });
  }

  const result = applyRemediation({
    filePath,
    lineNum: Number(lineNum),
    targetContent: targetContent || "",
    replacementContent,
    demoKey,
  });

  if (result.success) {
    res.json({ success: true, message: "Code patch successfully applied to local disk." });
  } else {
    res.status(500).json({ success: false, error: "REMEDIATION_FAILED", message: result.error });
  }
});

// --- Recursive directory scanning helper ---
function walkDirectory(dir: string, fileList: string[] = []): string[] {
  try {
    if (!fs.existsSync(dir)) return fileList;
    const stat = fs.statSync(dir);
    if (!stat.isDirectory()) {
      const ext = path.extname(dir).toLowerCase();
      const SUPPORTED_EXTS = [".tf", ".tfvars", ".yaml", ".yml", ".py", ".scala", ".java", ".sql", ".ts", ".js", ".php", ".rb"];
      if (SUPPORTED_EXTS.includes(ext) || ["Gemfile", "composer.json", "package.json", "pom.xml", "build.gradle", "manage.py", "wsgi.py"].includes(path.basename(dir))) {
        fileList.push(dir);
      }
      return fileList;
    }
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const filePath = path.join(dir, file);
      const childStat = fs.statSync(filePath);
      if (childStat.isDirectory()) {
        if (file !== "node_modules" && file !== ".git" && file !== ".terraform" && file !== "dist" && file !== "build") {
          walkDirectory(filePath, fileList);
        }
      } else {
        const ext = path.extname(file).toLowerCase();
        const SUPPORTED_EXTS = [".tf", ".tfvars", ".yaml", ".yml", ".py", ".scala", ".java", ".sql", ".ts", ".js", ".php", ".rb"];
        if (SUPPORTED_EXTS.includes(ext) || file === "Gemfile" || file === "composer.json" || file === "package.json" || file === "pom.xml" || file === "build.gradle" || file === "manage.py" || file === "wsgi.py") {
          fileList.push(filePath);
        }
      }
    }
  } catch (err: any) {
    console.error(`Error reading directory ${dir}: ${err.message}`);
  }
  return fileList;
}

function getGitModifiedFiles(workspaceDir: string): string[] {
  try {
    const { execSync } = require("child_process");
    const resolvedWorkspace = path.resolve(workspaceDir);
    const isFile = fs.existsSync(resolvedWorkspace) && fs.statSync(resolvedWorkspace).isFile();
    const cwd = isFile ? path.dirname(resolvedWorkspace) : resolvedWorkspace;
    const gitRoot = execSync("git rev-parse --show-toplevel", { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const output = execSync("git status --porcelain", { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] });
    const files = new Set<string>();
    output.split("\n").forEach((line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const gitPath = trimmed.substring(3).replace(/^"|"$/g, "").trim();
      if (gitPath) {
        const absPath = path.resolve(gitRoot, gitPath);
        const relToWorkspace = isFile 
          ? path.basename(absPath) 
          : path.relative(resolvedWorkspace, absPath).replace(/\\/g, "/");
        files.add(relToWorkspace);
      }
    });
    return Array.from(files);
  } catch (e) {
    return [];
  }
}

// --- Get Workspace Analysis ---
app.get("/v1/workspace", async (req: Request, res: Response) => {
  const queryWorkspace = req.query.workspace as string;
  const workspaceDir = queryWorkspace || process.env.DRAWSYS_WORKSPACE_PATH || process.cwd();
  console.log(`GET /v1/workspace: Scanning codebase at ${workspaceDir}`);

  try {
    const filePaths = walkDirectory(workspaceDir);
    const isFile = fs.existsSync(workspaceDir) && fs.statSync(workspaceDir).isFile();
    const filesPayload = filePaths.map((filePath) => {
      const relativeName = isFile ? path.basename(filePath) : path.relative(workspaceDir, filePath).replace(/\\/g, "/");
      return {
        filename: relativeName,
        content: fs.readFileSync(filePath, "utf-8"),
        format: "auto",
      };
    });

    if (filesPayload.length === 0) {
      return res.json({
        title: "Empty Workspace",
        fileType: "mixed",
        diagramType: "mixed",
        nodes: [],
        edges: [],
        warnings: [],
        suggestions: [],
        agents: [],
        metadata: {
          sourceFiles: [],
          totalResources: 0,
          analysisVersion: "1.0.0",
          durationMs: 0,
          partialResults: false,
        },
      });
    }

    const drawsysMode = (req.headers["x-drawsys-mode"] || "regular") as "regular" | "agentic";
    const geminiKey = (req.headers["x-gemini-key"] || process.env.GEMINI_API_KEY) as string | undefined;
    const anthropicKey = (req.headers["x-anthropic-key"] || process.env.ANTHROPIC_API_KEY) as string | undefined;

    const diagramData = await performAnalysis(filesPayload, {
      maxNodes: 50,
      minSeverity: "low",
      includeOptimizations: true,
      drawsysMode,
      geminiKey,
      anthropicKey,
    });

    const modifiedFiles = getGitModifiedFiles(workspaceDir);
    diagramData.metadata = {
      ...diagramData.metadata,
      modifiedFiles,
    };

    res.json(diagramData);
  } catch (error: any) {
    console.error("Workspace scan error:", error);
    res.status(500).json({
      error: "WORKSPACE_SCAN_FAILED",
      message: error.message || "An error occurred during workspace analysis.",
    });
  }
});

// --- Chat with Developer Agent ---
app.post("/v1/chat", async (req: Request, res: Response) => {
  const { message, diagramData } = req.body;

  if (!message) {
    return res.status(400).json({ error: "Missing 'message' field." });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (apiKey) {
    // --- Online mode: Call Gemini ---
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
      const systemPrompt = `You are the Drawsys Developer Agent. You have access to the architecture analysis of the user's workspace.
The user is asking questions about the diagram data, security findings, or system configurations.
Respond concisely in clean markdown format.

Here is the current diagram data context:
- Title: ${diagramData?.title || "Unknown"}
- Total nodes: ${diagramData?.nodes?.length || 0}
- Nodes: ${JSON.stringify(diagramData?.nodes?.map((n: any) => ({ id: n.id, label: n.label, category: n.category, file: n.sourceRef })) || [])}
- Edges: ${JSON.stringify(diagramData?.edges?.map((e: any) => ({ from: e.from, to: e.to, label: e.label })) || [])}
- Warnings: ${JSON.stringify(diagramData?.warnings?.map((w: any) => ({ ruleId: w.ruleId, severity: w.severity, title: w.title, ref: w.sourceRef })) || [])}
- Suggestions: ${JSON.stringify(diagramData?.suggestions || [])}
`;

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: message }] }
          ],
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          }
        }),
      });

      if (!response.ok) {
        throw new Error(`Gemini API returned status ${response.status}`);
      }

      const result = await response.json();
      const answer = result?.candidates?.[0]?.content?.parts?.[0]?.text || "I was unable to retrieve a response from the model.";
      return res.json({ response: answer });
    } catch (err: any) {
      console.error("Gemini Chat failed:", err.message);
    }
  }

  // --- Offline Mode / Fallback: Deterministic/Rule-Based Parsing ---
  const query = message.toLowerCase();
  let reply = "";

  if (query.includes("warning") || query.includes("vulnerabilit") || query.includes("finding") || query.includes("security")) {
    const warnings = diagramData?.warnings || [];
    if (warnings.length === 0) {
      reply = "Great news! I scanned the workspace and found **0 security warnings**.";
    } else {
      reply = `I found **${warnings.length} security warnings** in the current workspace:\n\n`;
      warnings.forEach((w: any) => {
        const severity = w.severity ? w.severity.toUpperCase() : "UNKNOWN";
        const ruleId = w.ruleId || "UNKNOWN";
        const title = w.title || "No Title";
        const sourceRef = w.sourceRef || "unknown";
        reply += `- **[${severity}] ${ruleId}:** ${title} (at \`${sourceRef}\`)\n`;
      });
      reply += "\nUse `drawsys fix warnings` to apply automatic patches for fixable rules.";
    }
  } else if (query.includes("resource") || query.includes("node") || query.includes("component") || query.includes("list")) {
    const nodes = diagramData?.nodes || [];
    if (nodes.length === 0) {
      reply = "The current diagram has no nodes. Please load a demo or upload configuration files.";
    } else {
      reply = `Here is a list of the **${nodes.length} nodes** mapped in the workspace:\n\n`;
      nodes.forEach((n: any) => {
        const label = n.label || "Unnamed";
        const id = n.id || "unknown";
        const category = n.category || "unknown";
        const sourceRef = n.sourceRef || "unknown";
        reply += `- **${label}** (\`${id}\`): Category: *${category}*, defined at \`${sourceRef}\`\n`;
      });
    }
  } else if (query.includes("connection") || query.includes("edge") || query.includes("flow") || query.includes("link")) {
    const edges = diagramData?.edges || [];
    if (edges.length === 0) {
      reply = "No dependency connections or flow edges have been mapped in the current layout.";
    } else {
      reply = `Here are the mapped system connections:\n\n`;
      edges.forEach((e: any) => {
        const from = e.from || "unknown";
        const to = e.to || "unknown";
        reply += `- \`${from}\` ➔ \`${to}\`${e.label ? ` via *${e.label}*` : ""}\n`;
      });
    }
  } else if (query.includes("suggest") || query.includes("optimization") || query.includes("cost") || query.includes("performance")) {
    const suggestions = diagramData?.suggestions || [];
    if (suggestions.length === 0) {
      reply = "There are currently no optimization suggestions for this workspace.";
    } else {
      reply = `Here are **${suggestions.length} optimization suggestions** for the workspace:\n\n`;
      suggestions.forEach((s: any) => {
        const icon = s.icon || "💡";
        const title = s.title || "Optimization";
        const detail = s.detail || "";
        const category = s.category || "general";
        reply += `- **${icon} ${title}:** ${detail} (Category: *${category}*)\n`;
      });
    }
  } else {
    reply = `I am running in **Offline Mode** (no \`GEMINI_API_KEY\` found). I can help you with specific deterministic queries:\n\n` +
      `- Ask about **warnings / security** to see system vulnerabilities.\n` +
      `- Ask about **resources / nodes** to list all visualized infrastructure or flow points.\n` +
      `- Ask about **connections / flows** to see dependency relationships.\n` +
      `- Ask about **suggestions / optimizations** to see cost or performance advice.\n\n` +
      `*To enable full generative natural language responses, export your GEMINI_API_KEY environment variable and restart the server.*`;
  }

  res.json({ response: reply });
});

// --- Server-Sent Events (SSE) Workspace Watcher Connection ---
app.get("/v1/watch", (req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const drawsysMode = (req.query.mode || "regular") as "regular" | "agentic";
  const geminiKey = req.query.geminiKey as string | undefined;
  const anthropicKey = req.query.anthropicKey as string | undefined;

  registerSseClient(res, { drawsysMode, geminiKey, anthropicKey });

  const queryWorkspace = req.query.workspace as string;
  if (queryWorkspace && fs.existsSync(queryWorkspace)) {
    let watchDir = queryWorkspace;
    if (fs.statSync(watchDir).isFile()) {
      watchDir = path.dirname(watchDir);
    }
    setupWatcher(watchDir);
  }

  req.on("close", () => {
    removeSseClient(res);
  });
});

// --- Serve static React bundle ---
const webDistPath = path.resolve(__dirname, "../../web/dist");
if (fs.existsSync(webDistPath)) {
  console.log(`Serving frontend static assets from: ${webDistPath}`);
  app.use(express.static(webDistPath));
  app.get("*", (req: Request, res: Response, next) => {
    if (req.path.startsWith("/v1/")) {
      return next();
    }
    res.sendFile(path.join(webDistPath, "index.html"));
  });
} else {
  console.warn(`Web static distribution not found at: ${webDistPath}. API server will run without dashboard frontend.`);
}

app.listen(PORT, () => {
  console.log(`Drawsys API server listening on http://localhost:${PORT}`);

  // Setup the file system watcher
  let watchDir = process.env.TOPOS_WORKSPACE_PATH;
  if (watchDir && fs.existsSync(watchDir) && fs.statSync(watchDir).isFile()) {
    watchDir = path.dirname(watchDir);
  }
  if (!watchDir || !fs.existsSync(watchDir)) {
    watchDir = path.join(__dirname, "demos", "aws-prod");
    if (!fs.existsSync(watchDir)) {
      watchDir = path.join(__dirname, "..", "src", "demos", "aws-prod");
    }
    if (!fs.existsSync(watchDir)) {
      watchDir = path.resolve(process.cwd(), "apps/api/src/demos", "aws-prod");
    }
  }
  setupWatcher(watchDir);
});
