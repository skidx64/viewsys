import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@drawsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runCICDParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Drawsys CI/CD Specialist Parser. Analyze the uploaded workflow/pipeline files.

Identify:
1. Workflow triggers (push, PR, schedule, manual dispatch), deploy jobs, build jobs, test jobs, lint jobs.
2. Job dependencies (needs/depends_on), matrix strategies, environment deployments.
3. Action versions — flag non-pinned actions using @master/@main instead of SHA pins.
4. Caching strategies (actions/cache, pip cache, npm cache).
5. Secret usage patterns — flag any plain-text secrets NOT using repository secrets ($\{{ secrets.* }}).
6. Artifact uploads/downloads between jobs.
7. Environment protection rules, approval gates, and deployment targets.

Return a valid JSON object matching the Drawsys AgentOutput schema. Prefix all node IDs with 'cicd-'.
Create a node for each detected job/stage with descriptive sublabels showing the step actions.`;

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

  // ─── Enhanced Offline Rule Engine ───────────────────────────────────
  if (nodes.length === 0) {

    // Detect CI/CD platform
    let platform = "Unknown";
    const allFilenames = input.files.map(f => f.filename.toLowerCase());
    const allContent = input.files.map(f => f.content).join("\n");

    if (allFilenames.some(f => f.includes(".github/workflows"))) platform = "GitHub Actions";
    else if (allFilenames.some(f => f.includes("jenkinsfile"))) platform = "Jenkins";
    else if (allFilenames.some(f => f.includes(".gitlab-ci"))) platform = "GitLab CI";
    else if (allFilenames.some(f => f.includes("azure-pipelines"))) platform = "Azure DevOps";
    else if (allFilenames.some(f => f.includes("bitbucket-pipelines"))) platform = "Bitbucket Pipelines";
    else if (allFilenames.some(f => f.includes("cloudbuild"))) platform = "Google Cloud Build";
    else if (allContent.includes("circleci")) platform = "CircleCI";

    // ── Parse GitHub Actions YAML ──
    const detectedJobs: { name: string; steps: string[]; needs: string[] }[] = [];
    const detectedTriggers: string[] = [];
    const detectedActions: { name: string; version: string; file: string; line: number }[] = [];
    let hasCaching = false;
    let hasMatrixStrategy = false;

    for (const file of input.files) {
      const content = file.content;
      const lines = content.split("\n");

      // Extract triggers
      const triggerMatch = content.match(/on:\s*\n((?:\s+.+\n)*)/);
      if (triggerMatch) {
        const triggerBlock = triggerMatch[1];
        if (triggerBlock.includes("push")) detectedTriggers.push("push");
        if (triggerBlock.includes("pull_request")) detectedTriggers.push("pull_request");
        if (triggerBlock.includes("schedule")) detectedTriggers.push("schedule");
        if (triggerBlock.includes("workflow_dispatch")) detectedTriggers.push("manual");
        if (triggerBlock.includes("release")) detectedTriggers.push("release");
      }
      // Simple trigger formats: on: push, on: [push, pull_request]
      const simpleTrigger = content.match(/on:\s*\[?([^\n\]]+)\]?/);
      if (simpleTrigger && detectedTriggers.length === 0) {
        const triggers = simpleTrigger[1].split(",").map(t => t.trim()).filter(Boolean);
        detectedTriggers.push(...triggers);
      }

      // Extract job names
      let inJobs = false;
      let currentJob = "";
      let currentIndent = 0;
      const jobSteps: Record<string, string[]> = {};
      const jobNeeds: Record<string, string[]> = {};

      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // Detect jobs section
        if (/^jobs:\s*$/.test(line)) {
          inJobs = true;
          return;
        }

        if (inJobs) {
          // Job name (2 spaces indented key)
          const jobMatch = line.match(/^  (\w[\w-]*):\s*$/);
          if (jobMatch) {
            currentJob = jobMatch[1];
            jobSteps[currentJob] = [];
            jobNeeds[currentJob] = [];
          }

          // needs: [job1, job2]
          const needsMatch = line.match(/needs:\s*\[?([^\]]+)\]?/);
          if (needsMatch && currentJob) {
            const deps = needsMatch[1].split(",").map(s => s.trim().replace(/['"`]/g, "")).filter(Boolean);
            jobNeeds[currentJob] = deps;
          }

          // Strategy matrix
          if (line.includes("matrix:")) hasMatrixStrategy = true;

          // Cache action
          if (line.includes("actions/cache")) hasCaching = true;

          // Detect uses: actions
          const usesMatch = line.match(/uses:\s*['"]?([^'"#\s]+)['"]?/);
          if (usesMatch) {
            const action = usesMatch[1];
            const parts = action.split("@");
            const actionName = parts[0];
            const version = parts[1] || "latest";
            detectedActions.push({ name: actionName, version, file: file.filename, line: lineNum });

            if (currentJob) {
              jobSteps[currentJob].push(actionName.split("/").pop() || actionName);
            }
          }

          // Detect run steps
          const runMatch = line.match(/run:\s*['"]?(.+?)['"]?\s*$/);
          if (runMatch && currentJob) {
            const cmd = runMatch[1].trim().substring(0, 30);
            jobSteps[currentJob].push(cmd);
          }
        }

        // ── Security Rules ──

        // CICD-001: Wildcard permissions
        if (line.includes("write-all") || (line.includes("permissions:") && line.includes("write-all"))) {
          warnings.push({ ruleId: "CICD-001", severity: "high", title: "CI/CD has write-all wildcard permissions", detail: "Workflow permissions set to 'write-all'. This grants write tokens to any untrusted action code, enabling supply chain attacks.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["cicd-trigger"] });
        }

        // CICD-002: Hardcoded token
        if (/secret|token|api_key/i.test(line) && !line.includes("secrets.") && line.includes(":") && !line.includes("${{") && !line.trimStart().startsWith("#")) {
          warnings.push({ ruleId: "CICD-002", severity: "critical", title: "Potential plain-text secret in CI/CD config", detail: "A plain-text secret or token has been declared directly inside workflow file. Use repository secrets (${{ secrets.MY_SECRET }}).", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["cicd-build"] });
        }

        // CICD-003: Non-pinned action version
        if (line.includes("uses:") && (line.includes("@master") || line.includes("@main") || line.includes("@latest"))) {
          warnings.push({ ruleId: "CICD-003", severity: "medium", title: "CI/CD action uses unpinned mutable version", detail: "Action references @master/@main/@latest instead of a pinned SHA commit hash. An upstream compromise could inject malicious code into builds.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["cicd-build"] });
        }

        // Jenkins-specific
        if (file.filename.toLowerCase().includes("jenkinsfile")) {
          const stageMatch = line.match(/stage\s*\(\s*['"]([^'"]+)['"]\s*\)/);
          if (stageMatch) {
            const stageName = stageMatch[1];
            if (!jobSteps[stageName]) jobSteps[stageName] = [];
          }
        }

        // GitLab CI stages
        if (file.filename.toLowerCase().includes(".gitlab-ci")) {
          const stageDefMatch = line.match(/^(\w[\w-]*):\s*$/);
          if (stageDefMatch && !["stages", "variables", "cache", "image", "before_script", "after_script", "services", "include", "default"].includes(stageDefMatch[1])) {
            if (!jobSteps[stageDefMatch[1]]) jobSteps[stageDefMatch[1]] = [];
          }
        }
      });

      // Create job objects
      for (const [jobName, steps] of Object.entries(jobSteps)) {
        detectedJobs.push({ name: jobName, steps, needs: jobNeeds[jobName] || [] });
      }
    }

    // ── Create Nodes ──
    const triggerLabel = detectedTriggers.length > 0 ? detectedTriggers.join(", ") : "push/pr events";
    nodes.push({
      id: "cicd-trigger",
      label: `${platform} Trigger`,
      sublabel: `on: ${triggerLabel}`,
      category: "ingress",
      suggestedX: 0, suggestedY: 0,
      sourceRef: "workflows:1"
    });

    if (detectedJobs.length > 0) {
      // Create a node for each job (up to 8)
      detectedJobs.slice(0, 8).forEach((job, i) => {
        const jobId = `cicd-job-${i}`;
        const stepsLabel = job.steps.length > 0 ? job.steps.slice(0, 3).join(" → ") : "configured steps";
        const jobCategory = job.name.toLowerCase().includes("deploy") ? "container" : (job.name.toLowerCase().includes("test") ? "monitor" : "compute");
        nodes.push({
          id: jobId,
          label: job.name,
          sublabel: stepsLabel,
          category: jobCategory,
          suggestedX: 0, suggestedY: 0,
          sourceRef: `workflows:${10 + i * 10}`
        });

        // Connect trigger or dependent jobs
        if (job.needs.length > 0) {
          job.needs.forEach(dep => {
            const depIdx = detectedJobs.findIndex(j => j.name === dep);
            if (depIdx !== -1 && depIdx < 8) {
              edges.push({ from: `cicd-job-${depIdx}`, to: jobId, label: "triggers" });
            }
          });
        } else {
          edges.push({ from: "cicd-trigger", to: jobId, label: "starts" });
        }
      });
    } else {
      // Fallback generic nodes
      nodes.push(
        { id: "cicd-build", label: "Build Job", sublabel: `${platform} compile & checks`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "workflows:10" },
        { id: "cicd-deploy", label: "Deploy Job", sublabel: `${platform} publish outputs`, category: "container", suggestedX: 0, suggestedY: 0, sourceRef: "workflows:20" }
      );
      edges.push(
        { from: "cicd-trigger", to: "cicd-build", label: "starts" },
        { from: "cicd-build", to: "cicd-deploy", label: "triggers" }
      );
    }

    // ── Suggestions ──
    if (input.options.includeOptimizations) {
      if (!hasCaching) {
        suggestions.push({ icon: "⚡", title: "Implement CI/CD Dependency Caching", detail: "No caching action (actions/cache) detected. Enable npm/pip/gradle caching to reduce build times by up to 50%.", category: "performance" });
      }

      if (hasMatrixStrategy) {
        suggestions.push({ icon: "🔄", title: "Matrix strategy detected — good practice", detail: "Matrix builds enable parallel testing across multiple OS/language versions. Ensure fail-fast is enabled to abort early on failures.", category: "reliability" });
      }

      const unpinnedActions = detectedActions.filter(a => ["master", "main", "latest"].includes(a.version));
      if (unpinnedActions.length > 0) {
        suggestions.push({ icon: "🔒", title: `Pin ${unpinnedActions.length} action(s) to SHA commits`, detail: `Actions like ${unpinnedActions.slice(0, 2).map(a => a.name).join(", ")} use mutable tags. Pin to full SHA hashes to prevent supply chain attacks.`, category: "security" });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "cicd",
    nodes,
    edges,
    warnings,
    suggestions,
    metadata: {
      confidence: provider ? 0.95 : 0.8,
      parseErrors,
      truncated: false,
      durationMs
    }
  };
}
