#!/usr/bin/env node

import { Command } from "commander";
import fs from "fs";
import path from "path";
import os from "os";
import { spawn, exec } from "child_process";
import readline from "readline";
import { DiagramData, Severity } from "@viewsys/shared";

const program = new Command();
const defaultOutDir = path.join(os.tmpdir(), "viewsys-output");

program
  .name("viewsys")
  .description("Viewsys CLI — The shape of your system.")
  .version("1.0.0");

// Helper to recursively list files
function walkDirectory(dir: string, fileList: string[] = []): string[] {
  try {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const filePath = path.join(dir, file);
      const stat = fs.statSync(filePath);
      if (stat.isDirectory()) {
        if (file !== "node_modules" && file !== ".git" && file !== ".terraform" && file !== "dist" && file !== "build") {
          walkDirectory(filePath, fileList);
        }
      } else {
        const ext = path.extname(file).toLowerCase();
        const base = path.basename(file);
        const SUPPORTED_EXTS = [".tf", ".tfvars", ".yaml", ".yml", ".py", ".scala", ".java", ".sql", ".ts", ".js", ".php", ".rb"];
        if (SUPPORTED_EXTS.includes(ext) || [
          "Gemfile", "composer.json", "package.json", "pom.xml", "build.gradle", "manage.py", "wsgi.py"
        ].includes(base)) {
          fileList.push(filePath);
        }
      }
    }
  } catch (err: any) {
    console.error(`Error reading directory ${dir}: ${err.message}`);
  }
  return fileList;
}

// Map severity to numeric weight for comparison
const SEVERITY_WEIGHTS: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function getRequestHeaders(mode?: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (mode) {
    headers["x-viewsys-mode"] = mode;
  }
  if (process.env.GEMINI_API_KEY) {
    headers["x-gemini-key"] = process.env.GEMINI_API_KEY;
  }
  if (process.env.ANTHROPIC_API_KEY) {
    headers["x-anthropic-key"] = process.env.ANTHROPIC_API_KEY;
  } else if (process.env.CLAUDE_API_KEY) {
    headers["x-anthropic-key"] = process.env.CLAUDE_API_KEY;
  }
  return headers;
}

// --- Command: analyze ---
program
  .command("analyze")
  .description("Analyze infrastructure or data pipeline definitions in a directory")
  .argument("<path>", "Path to directory or file to analyze")
  .option("-f, --format <format>", "Explicit format to parse (terraform, kubernetes, docker-compose, cloudformation, auto)", "auto")
  .option("-o, --output <output>", "Output format (json, markdown)", "json")
  .option("--out-dir <dir>", "Output directory path", defaultOutDir)
  .option("--fail-on <severity>", "Exit code 1 on findings of this severity or higher (critical, high, medium, low)")
  .option("--min-severity <severity>", "Minimum severity to report", "low")
  .option("--mode <mode>", "Analysis mode (regular, agentic)", "regular")
  .action(async (targetPath, options) => {
    console.log(`Viewsys CLI v1.0.0 — Analyzing target: ${targetPath}`);

    const absolutePath = path.resolve(targetPath);
    let filesPayload: { filename: string; content: string; format: string }[] = [];

    if (!fs.existsSync(absolutePath)) {
      console.error(`Error: Target path does not exist: ${targetPath}`);
      process.exit(1);
    }

    const stat = fs.statSync(absolutePath);
    if (stat.isDirectory()) {
      const matchedFiles = walkDirectory(absolutePath);
      for (const file of matchedFiles) {
        filesPayload.push({
          filename: path.basename(file),
          content: fs.readFileSync(file, "utf-8"),
          format: options.format,
        });
      }
    } else {
      filesPayload.push({
        filename: path.basename(absolutePath),
        content: fs.readFileSync(absolutePath, "utf-8"),
        format: options.format,
      });
    }

    if (filesPayload.length === 0) {
      console.log("No valid configuration files (.tf, .yaml, .yml) found to analyze.");
      process.exit(0);
    }

    console.log(`Scanning ${filesPayload.length} configuration file(s)...`);

    // Call local API (default to localhost:3001)
    const apiUrl = process.env.VIEWSYS_API_URL || "http://localhost:3001/v1/analyze";
    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: getRequestHeaders(options.mode),
        body: JSON.stringify({
          files: filesPayload,
          options: {
            minSeverity: options.minSeverity,
            includeOptimizations: true,
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Error: Analysis server returned status ${response.status}. Details:\n${errorText}`);
        console.error("\nPlease make sure that the Viewsys API server is running (use 'viewsys serve' command).");
        process.exit(1);
      }

      const resJson: any = await response.json();
      if (!resJson.success || !resJson.data) {
        console.error(`Analysis failed: ${resJson.message || "Unknown server error"}`);
        process.exit(1);
      }

      const diagramData: DiagramData = resJson.data;

      // Handle output directory creation
      const outDir = path.resolve(options.outDir);
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      if (options.output === "json") {
        const jsonContent = JSON.stringify(diagramData, null, 2);
        console.log(jsonContent);
        fs.writeFileSync(path.join(outDir, "diagram.json"), jsonContent);
        console.log(`\n[Success] Output written to ${path.join(outDir, "diagram.json")}`);
      } else if (options.output === "markdown") {
        let md = `# Viewsys Security Report\n\n`;
        md += `**Scanned Files:** ${diagramData.metadata.sourceFiles.join(", ")}\n`;
        md += `**Total Nodes Found:** ${diagramData.nodes.length}\n`;
        md += `**Analysis Duration:** ${diagramData.metadata.durationMs}ms\n\n`;

        md += `## Security Findings\n\n`;
        if (diagramData.warnings.length === 0) {
          md += `✓ No security warnings detected.\n\n`;
        } else {
          md += `| Rule ID | Severity | Title | Details | Reference |\n`;
          md += `| --- | --- | --- | --- | --- |\n`;
          for (const w of diagramData.warnings) {
            md += `| ${w.ruleId} | **${w.severity.toUpperCase()}** | ${w.title} | ${w.detail} | \`${w.sourceRef}\` |\n`;
          }
          md += `\n`;
        }

        md += `## Optimization Suggestions\n\n`;
        if (diagramData.suggestions.length === 0) {
          md += `✓ No suggestions available.\n\n`;
        } else {
          md += `| Icon | Category | Title | Description |\n`;
          md += `| --- | --- | --- | --- |\n`;
          for (const s of diagramData.suggestions) {
            md += `| ${s.icon} | ${s.category.toUpperCase()} | ${s.title} | ${s.detail} |\n`;
          }
          md += `\n`;
        }

        console.log(md);
        fs.writeFileSync(path.join(outDir, "report.md"), md);
        console.log(`\n[Success] Output report written to ${path.join(outDir, "report.md")}`);
      }

      // Check exit criteria based on fail-on options
      if (options.failOn) {
        const threshold = SEVERITY_WEIGHTS[options.failOn.toLowerCase() as Severity];
        if (threshold !== undefined) {
          const failures = diagramData.warnings.filter(
            (w) => SEVERITY_WEIGHTS[w.severity] >= threshold
          );
          if (failures.length > 0) {
            console.error(`\n[Failure] ${failures.length} warning(s) met or exceeded the '${options.failOn}' severity threshold.`);
            process.exit(1);
          }
        }
      }
    } catch (err: any) {
      console.error(`Error connecting to analysis service: ${err.message}`);
      console.error("Please make sure that the Viewsys API server is running (use 'viewsys serve' command).");
      process.exit(1);
    }
  });

// --- Helper to open default browser cross-platform ---
function openBrowser(url: string) {
  const platform = process.platform;
  let command = "";
  if (platform === "win32") {
    command = `start "" "${url}"`;
  } else if (platform === "darwin") {
    command = `open "${url}"`;
  } else {
    command = `xdg-open "${url}"`;
  }
  exec(command, (err) => {
    if (err) {
      console.error(`Failed to open browser: ${err.message}`);
    }
  });
}

// --- Helper to ensure background API server is running ---
async function ensureServerRunning(targetPath?: string): Promise<string> {
  const port = "3001";
  try {
    const res = await fetch(`http://localhost:${port}/v1/health`);
    if (res.ok) return `http://localhost:${port}`;
  } catch (e) {}

  console.log("Viewsys API server not detected. Launching local API server...");
  const apiPath = path.resolve(__dirname, "../../../apps/api/dist/index.js");

  if (!fs.existsSync(apiPath)) {
    console.error(`Error: Backend service is not built. Please run "pnpm build" in the workspace root first.`);
    process.exit(1);
  }

  const child = spawn("node", [apiPath], {
    env: { 
      ...process.env, 
      PORT: port,
      VIEWSYS_WORKSPACE_PATH: targetPath ? path.resolve(targetPath) : process.cwd()
    },
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  // Wait for health check to pass
  for (let i = 0; i < 15; i++) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    try {
      const res = await fetch(`http://localhost:${port}/v1/health`);
      if (res.ok) {
        console.log("Local API server started successfully.");
        return `http://localhost:${port}`;
      }
    } catch (e) {}
  }
  throw new Error("Could not start local API server on port 3001.");
}

// --- Helper to apply code fixes to disk ---
async function runFixWarnings(absolutePath: string, serverUrl: string) {
  console.log("Analyzing workspace files for auto-remediations...");
  let diagramData: any = null;
  try {
    const response = await fetch(`${serverUrl}/v1/workspace`, {
      headers: getRequestHeaders()
    });
    if (response.ok) {
      diagramData = await response.json();
    }
  } catch (e) {
    console.error("Failed to fetch workspace diagram data.");
    return;
  }

  if (!diagramData || !diagramData.warnings || diagramData.warnings.length === 0) {
    console.log("No security warnings found to remediate.");
    return;
  }

  const fixableWarnings = diagramData.warnings.filter((w: any) => w.fixDiff);
  if (fixableWarnings.length === 0) {
    console.log(`Found ${diagramData.warnings.length} warning(s), but none have automated remediations configured.`);
    return;
  }

  console.log(`Found ${fixableWarnings.length} fixable warning(s). Applying patches in-place...`);

  let successCount = 0;
  for (const w of fixableWarnings) {
    const parts = w.sourceRef.split(":");
    if (parts.length < 2) continue;
    const relPath = parts[0];
    const lineNum = parseInt(parts[1], 10);
    // Resolve relative path to absolute workspace path
    const baseDir = fs.statSync(absolutePath).isFile() ? path.dirname(absolutePath) : absolutePath;
    const filePath = path.resolve(baseDir, relPath);

    console.log(`Applying fix for rule ${w.ruleId} on ${relPath}:${lineNum}...`);

    try {
      const response = await fetch(`${serverUrl}/v1/remediate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filePath,
          lineNum,
          targetContent: w.fixDiff.before,
          replacementContent: w.fixDiff.after,
        }),
      });

      if (response.ok) {
        console.log(`✓ [Success] Fixed ${w.ruleId} in ${relPath}`);
        successCount++;
      } else {
        const errJson = await response.json().catch(() => ({}));
        console.error(`✗ [Failed] Could not fix ${w.ruleId}: ${errJson.message || "Unknown server error"}`);
      }
    } catch (err: any) {
      console.error(`✗ [Error] Could not connect for patch: ${err.message}`);
    }
  }

  console.log(`\nRemediation complete. Applied ${successCount} of ${fixableWarnings.length} patches.`);
}

// --- Command: serve ---
program
  .command("serve")
  .description("Launch a local server to view the interactive diagram dashboard")
  .argument("[path]", "Path to directory or file to visualize", ".")
  .option("-p, --port <port>", "Port to run the API server on", "3001")
  .action((targetPath, options) => {
    const port = options.port;
    console.log(`Viewsys Server initializing on port ${port}...`);

    const apiPath = path.resolve(__dirname, "../../../apps/api/dist/index.js");

    if (!fs.existsSync(apiPath)) {
      console.error(`Error: Backend service is not built. Please run "pnpm build" in the workspace root first.`);
      process.exit(1);
    }

    const child = spawn("node", [apiPath], {
      env: { 
        ...process.env, 
        PORT: port,
        VIEWSYS_WORKSPACE_PATH: path.resolve(targetPath)
      },
      stdio: "inherit",
    });

    // Automatically open the user's default browser with target path context
    setTimeout(() => {
      const absPath = path.resolve(targetPath);
      console.log(`Opening dashboard at http://localhost:${port}...`);
      openBrowser(`http://localhost:${port}?workspace=${encodeURIComponent(absPath)}`);
    }, 1500);

    child.on("error", (err) => {
      console.error(`Failed to start API server process: ${err.message}`);
    });

    child.on("exit", (code) => {
      console.log(`API server exited with code ${code}`);
      process.exit(code || 0);
    });
  });

// --- Command: generate ---
program
  .command("generate")
  .description("Generate diagram, launch local serve server, and automatically load application in default browser")
  .argument("[path]", "Path to directory or file to generate from", ".")
  .option("-p, --port <port>", "Port to run the API server on", "3001")
  .option("-o, --output <output>", "Output format (json, markdown)", "json")
  .option("--out-dir <dir>", "Output directory path", defaultOutDir)
  .option("--mode <mode>", "Analysis mode (regular, agentic)", "regular")
  .action(async (targetPath, options) => {
    console.log(`Viewsys CLI — Generating topology from: ${targetPath}`);

    const absolutePath = path.resolve(targetPath);
    if (!fs.existsSync(absolutePath)) {
      console.error(`Error: Target path does not exist: ${targetPath}`);
      process.exit(1);
    }

    let serverUrl = "";
    try {
      serverUrl = await ensureServerRunning(absolutePath);
    } catch (err: any) {
      console.error(err.message);
      process.exit(1);
    }

    let filesPayload: { filename: string; content: string; format: string }[] = [];
    const stat = fs.statSync(absolutePath);
    if (stat.isDirectory()) {
      const matchedFiles = walkDirectory(absolutePath);
      for (const file of matchedFiles) {
        filesPayload.push({
          filename: path.relative(absolutePath, file).replace(/\\/g, "/"),
          content: fs.readFileSync(file, "utf-8"),
          format: "auto",
        });
      }
    } else {
      filesPayload.push({
        filename: path.basename(absolutePath),
        content: fs.readFileSync(absolutePath, "utf-8"),
        format: "auto",
      });
    }

    if (filesPayload.length === 0) {
      console.log("No valid configuration files found to generate topology.");
      process.exit(0);
    }

    console.log(`Scanning ${filesPayload.length} configuration file(s) and sending to analysis service...`);

    try {
      const response = await fetch(`${serverUrl}/v1/analyze`, {
        method: "POST",
        headers: getRequestHeaders(options.mode),
        body: JSON.stringify({
          files: filesPayload,
          options: {
            minSeverity: "low",
            includeOptimizations: true,
          },
        }),
      });

      if (!response.ok) {
        console.error(`Analysis failed with status ${response.status}`);
        process.exit(1);
      }

      const resJson: any = await response.json();
      const diagramData = resJson.data;

      const outDir = path.resolve(options.outDir);
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      const jsonContent = JSON.stringify(diagramData, null, 2);
      fs.writeFileSync(path.join(outDir, "diagram.json"), jsonContent);
      console.log(`[Success] Output written to ${path.join(outDir, "diagram.json")}`);

      console.log(`Launching visual dashboard...`);
      openBrowser(`${serverUrl}?workspace=${encodeURIComponent(absolutePath)}`);
    } catch (err: any) {
      console.error(`Error during generation: ${err.message}`);
      process.exit(1);
    }
  });

// --- Command: chat ---
program
  .command("chat")
  .description("Start an interactive chat session with the Viewsys developer agent")
  .argument("[path]", "Path to directory to chat about", ".")
  .action(async (targetPath) => {
    const absolutePath = path.resolve(targetPath);
    if (!fs.existsSync(absolutePath)) {
      console.error(`Error: Target path does not exist: ${targetPath}`);
      process.exit(1);
    }

    console.log("Scanning workspace to establish context...");
    let serverUrl = "";
    try {
      serverUrl = await ensureServerRunning(absolutePath);
    } catch (err: any) {
      console.error(err.message);
      process.exit(1);
    }

    let diagramData: any = null;
    try {
      const response = await fetch(`${serverUrl}/v1/workspace`, {
        headers: getRequestHeaders()
      });
      if (response.ok) {
        diagramData = await response.json();
      }
    } catch (e) {}

    console.log("\n========================================================");
    console.log(" Viewsys Developer Agent Interactive Shell (v1.0.0)");
    console.log("========================================================");
    console.log("Type your questions about the system architecture or security issues.");
    console.log("Special commands:");
    console.log("  - 'list' or 'resources': show visual diagram nodes");
    console.log("  - 'warnings' or 'security': show detected findings");
    console.log("  - 'fix': apply proposed code remediation changes");
    console.log("  - 'help': print this help message");
    console.log("  - 'exit' or 'quit': end the interactive session");
    console.log("========================================================\n");

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: "viewsys> ",
    });

    rl.prompt();

    rl.on("line", async (line) => {
      const input = line.trim();
      if (!input) {
        rl.prompt();
        return;
      }

      const lower = input.toLowerCase();
      if (lower === "exit" || lower === "quit") {
        console.log("Goodbye!");
        process.exit(0);
      }

      if (lower === "help") {
        console.log("\nCommands: list, warnings, fix, help, exit\n");
        rl.prompt();
        return;
      }

      if (lower === "list" || lower === "resources") {
        if (!diagramData || !diagramData.nodes || diagramData.nodes.length === 0) {
          console.log("\nNo nodes found in the workspace.\n");
        } else {
          console.log(`\nMapped Workspace Resources (${diagramData.nodes.length}):`);
          diagramData.nodes.forEach((n: any) => {
            console.log(`  - [${n.category.toUpperCase()}] ${n.label} (${n.sublabel}) — Ref: ${n.sourceRef}`);
          });
          console.log("");
        }
        rl.prompt();
        return;
      }

      if (lower === "warnings" || lower === "security") {
        if (!diagramData || !diagramData.warnings || diagramData.warnings.length === 0) {
          console.log("\n✓ 0 security warnings detected!\n");
        } else {
          console.log(`\nSecurity Findings (${diagramData.warnings.length}):`);
          diagramData.warnings.forEach((w: any) => {
            console.log(`  - [${w.severity.toUpperCase()}] ${w.ruleId}: ${w.title}`);
            console.log(`    Detail: ${w.detail}`);
            console.log(`    Source: ${w.sourceRef}\n`);
          });
        }
        rl.prompt();
        return;
      }

      if (lower === "fix") {
        rl.close();
        await runFixWarnings(absolutePath, serverUrl);
        process.exit(0);
      }

      try {
        process.stdout.write("Agent is thinking...");
        const response = await fetch(`${serverUrl}/v1/chat`, {
          method: "POST",
          headers: getRequestHeaders(),
          body: JSON.stringify({
            message: input,
            diagramData,
          }),
        });

        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);

        if (!response.ok) {
          console.log(`Agent response failed: HTTP ${response.status}`);
        } else {
          const resJson: any = await response.json();
          console.log(`\n${resJson.response}\n`);
        }
      } catch (err: any) {
        readline.clearLine(process.stdout, 0);
        readline.cursorTo(process.stdout, 0);
        console.log(`Error communicating with agent: ${err.message}\n`);
      }

      rl.prompt();
    });
  });

// --- Command: fix ---
program
  .command("fix")
  .description("Apply automated code remediations to resolve security warnings in-place")
  .argument("[path]", "Path to directory to fix", ".")
  .action(async (targetPath) => {
    const absolutePath = path.resolve(targetPath);
    if (!fs.existsSync(absolutePath)) {
      console.error(`Error: Target path does not exist: ${targetPath}`);
      process.exit(1);
    }

    let serverUrl = "";
    try {
      serverUrl = await ensureServerRunning(absolutePath);
    } catch (err: any) {
      console.error(err.message);
      process.exit(1);
    }

    await runFixWarnings(absolutePath, serverUrl);
    process.exit(0);
  });

// --- Command: diff ---
program
  .command("diff")
  .description("Perform Git Diff Impact Analysis on local changes")
  .argument("[path]", "Path to directory to analyze diff from", ".")
  .option("--out-dir <dir>", "Output directory path", defaultOutDir)
  .action(async (targetPath, options) => {
    const absolutePath = path.resolve(targetPath);
    if (!fs.existsSync(absolutePath)) {
      console.error(`Error: Target path does not exist: ${targetPath}`);
      process.exit(1);
    }

    console.log("Analyzing local git changes for architecture impact...");
    let serverUrl = "";
    try {
      serverUrl = await ensureServerRunning(absolutePath);
    } catch (err: any) {
      console.error(err.message);
      process.exit(1);
    }

    let diagramData: any = null;
    try {
      const response = await fetch(`${serverUrl}/v1/workspace`, {
        headers: getRequestHeaders()
      });
      if (response.ok) {
        diagramData = await response.json();
      }
    } catch (e) {
      console.error(`Error: Could not fetch workspace diagram data from server.`);
      process.exit(1);
    }

    if (!diagramData) {
      console.error("Error: Diagram data is empty.");
      process.exit(1);
    }

    // Run git commands to get modified files
    let modifiedFiles: string[] = [];
    try {
      const { execSync } = require("child_process");
      const isFile = fs.statSync(absolutePath).isFile();
      const cwd = isFile ? path.dirname(absolutePath) : absolutePath;
      const gitRoot = execSync("git rev-parse --show-toplevel", { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      const gitOutput = execSync("git status --porcelain", { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] });
      
      gitOutput.split("\n").forEach((line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const gitPath = trimmed.substring(3).replace(/^"|"$/g, "").trim();
        if (gitPath) {
          const absPath = path.resolve(gitRoot, gitPath);
          const relToWorkspace = isFile
            ? path.basename(absPath)
            : path.relative(absolutePath, absPath).replace(/\\/g, "/");
          modifiedFiles.push(relToWorkspace);
        }
      });
    } catch (err: any) {
      console.error("\n[Error] Target path is not inside a git repository, or Git is not installed.");
      process.exit(1);
    }

    if (modifiedFiles.length === 0) {
      console.log("\n✓ No uncommitted local git changes detected. Architecture is clean.");
      process.exit(0);
    }

    console.log(`\nModified File(s) Detected in Git (${modifiedFiles.length}):`);
    modifiedFiles.forEach(f => console.log(`  - ${f}`));

    // Find directly affected nodes
    const directlyAffected = diagramData.nodes.filter((node: any) => {
      if (!node.sourceRef) return false;
      const parts = node.sourceRef.split(":");
      const nodeFile = parts[0];
      return modifiedFiles.some(f => nodeFile === f || nodeFile.endsWith("/" + f));
    });

    const directlyAffectedIds = new Set<string>(directlyAffected.map((n: any) => n.id));

    // Find transitively affected nodes downstream
    const transitivelyAffectedIds = new Set<string>();
    const edges = diagramData.edges || [];

    const findDownstream = (nodeId: string) => {
      edges.forEach((edge: any) => {
        if (edge.from === nodeId && !directlyAffectedIds.has(edge.to) && !transitivelyAffectedIds.has(edge.to)) {
          transitivelyAffectedIds.add(edge.to);
          findDownstream(edge.to);
        }
      });
    };

    directlyAffectedIds.forEach(id => findDownstream(id));

    const transitivelyAffected = diagramData.nodes.filter((n: any) => transitivelyAffectedIds.has(n.id));

    console.log(`\n======================================================`);
    console.log(` Viewsys Git Diff Impact Analysis Report`);
    console.log(`======================================================`);
    
    console.log(`\nDirectly Affected Resources (${directlyAffected.length}):`);
    if (directlyAffected.length === 0) {
      console.log("  (None — Modified configuration files do not map to nodes)");
    } else {
      directlyAffected.forEach((n: any) => {
        console.log(`  ⚡ [${n.category.toUpperCase()}] ${n.label} (Ref: ${n.sourceRef})`);
      });
    }

    console.log(`\nTransitively Affected Downstream Resources (${transitivelyAffected.length}):`);
    if (transitivelyAffected.length === 0) {
      console.log("  (None — No downstream dependency routes are impacted)");
    } else {
      transitivelyAffected.forEach((n: any) => {
        console.log(`  ↳ [${n.category.toUpperCase()}] ${n.label} (Ref: ${n.sourceRef})`);
      });
    }
    console.log(`======================================================\n`);

    // Save report
    const outDir = path.resolve(options.outDir);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    const reportContent = {
      timestamp: new Date().toISOString(),
      workspace: absolutePath,
      modifiedFiles,
      directlyAffected: directlyAffected.map((n: any) => ({ id: n.id, label: n.label, sourceRef: n.sourceRef })),
      transitivelyAffected: transitivelyAffected.map((n: any) => ({ id: n.id, label: n.label, sourceRef: n.sourceRef })),
    };

    fs.writeFileSync(path.join(outDir, "diff-impact.json"), JSON.stringify(reportContent, null, 2));
    console.log(`[Success] Impact report written to ${path.join(outDir, "diff-impact.json")}\n`);
  });

// --- Command: watch ---
program
  .command("watch")
  .description("Watch local configuration files and update diagram state automatically")
  .argument("<path>", "Path to directory or file to watch")
  .action((targetPath) => {
    console.log(`Viewsys Watcher active on: ${targetPath}`);
    console.log("Listening for save changes... (Not implemented in Phase 1)");
  });

program.parse(process.argv);
