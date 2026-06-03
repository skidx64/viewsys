import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@drawsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runDocumentationParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Drawsys Documentation & Project Config Specialist Parser. Analyze the uploaded spec, config, and documentation files.

Identify:
1. OpenAPI/Swagger specs: Extract actual endpoint paths, methods, descriptions. Check for security scheme definitions.
2. Package.json: Extract project name, version, scripts (dev/build/test/start), dependency count, engines, license.
3. README.md: Check for setup instructions, badges, architecture diagrams, contributing guide.
4. Configuration files: tsconfig.json, .eslintrc, .prettierrc, .editorconfig, Docker configs.
5. Missing documentation: Flag missing README, missing API spec, missing CONTRIBUTING.md, missing LICENSE.
6. API documentation quality: missing descriptions, missing examples, missing error responses.

Return a valid JSON object matching the Drawsys schema. Prefix all node IDs with 'doc-'.
Create descriptive sublabels like "OpenAPI 3.0 | 24 endpoints | JWT + API Key auth".`;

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

    let hasReadme = false;
    let hasOpenAPI = false;
    let hasPackageJson = false;
    let hasContributing = false;
    let hasLicense = false;
    let hasChangelog = false;

    // ── Parse each documentation file ──
    for (const file of input.files) {
      const content = file.content;
      const filename = file.filename.toLowerCase();
      const basename = filename.split("/").pop() || "";

      // ── OpenAPI / Swagger ──
      if (basename.includes("swagger") || basename.includes("openapi") || content.includes("openapi:") || content.includes("swagger:")) {
        hasOpenAPI = true;

        // Try to extract version
        let apiVersion = "3.0";
        const versionMatch = content.match(/openapi:\s*['"]?(\d+\.\d+\.\d+)/);
        if (versionMatch) apiVersion = versionMatch[1];
        const swaggerMatch = content.match(/swagger:\s*['"]?(\d+\.\d+)/);
        if (swaggerMatch) apiVersion = `Swagger ${swaggerMatch[1]}`;

        // Count endpoints
        const pathMatches = content.match(/^\s{2}\/[^\s:]+:\s*$/gm) || content.match(/['"]\/[^'"]+['"]:\s*$/gm);
        const endpointCount = pathMatches ? pathMatches.length : 0;

        // Count methods
        const methodMatches = content.match(/\b(get|post|put|patch|delete):\s*$/gm);
        const methodCount = methodMatches ? methodMatches.length : 0;

        // Check for security definitions
        const hasSecurity = content.includes("securityDefinitions") || content.includes("securitySchemes") || content.includes("security:");
        const securitySchemes: string[] = [];
        if (content.includes("bearerAuth") || content.includes("Bearer")) securitySchemes.push("JWT Bearer");
        if (content.includes("apiKey") || content.includes("ApiKey")) securitySchemes.push("API Key");
        if (content.includes("oauth2") || content.includes("OAuth2")) securitySchemes.push("OAuth2");
        if (content.includes("basicAuth") || content.includes("basic")) securitySchemes.push("Basic");

        const secLabel = securitySchemes.length > 0 ? securitySchemes.join(" + ") : "None";

        nodes.push({
          id: "doc-spec",
          label: `OpenAPI ${apiVersion}`,
          sublabel: `${methodCount > 0 ? methodCount : endpointCount} endpoint${(methodCount || endpointCount) !== 1 ? "s" : ""} | Auth: ${secLabel}`,
          category: "ingress",
          suggestedX: 0, suggestedY: 0,
          sourceRef: `${file.filename}:1`
        });

        // Warnings
        if (!hasSecurity) {
          warnings.push({ ruleId: "DOC-001", severity: "high", title: "API specification lacks security schemes", detail: "OpenAPI/Swagger schema defines endpoints but does not document any security schemes (JWT, OAuth2, API Keys). Clients won't know how to authenticate.", sourceRef: `${file.filename}:1`, nodeIds: ["doc-spec"] });
        }

        // Extract actual paths and create endpoint nodes (up to 6)
        const pathLines = content.split("\n");
        const extractedPaths: { path: string; methods: string[] }[] = [];
        let currentPath = "";
        pathLines.forEach(line => {
          const pathDef = line.match(/^\s{2}(\/[^\s:]+):\s*$/);
          if (pathDef) {
            currentPath = pathDef[1];
            extractedPaths.push({ path: currentPath, methods: [] });
          }
          const methodDef = line.match(/^\s{4}(get|post|put|patch|delete):\s*$/);
          if (methodDef && extractedPaths.length > 0) {
            extractedPaths[extractedPaths.length - 1].methods.push(methodDef[1].toUpperCase());
          }
        });

        extractedPaths.slice(0, 6).forEach((ep, i) => {
          const epId = `doc-ep-${i}`;
          const methodStr = ep.methods.length > 0 ? ep.methods.join("/") : "ANY";
          nodes.push({ id: epId, label: `${methodStr} ${ep.path}`, sublabel: "Documented API endpoint", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: `${file.filename}:1` });
          edges.push({ from: "doc-spec", to: epId, label: "defines" });
        });
      }

      // ── package.json ──
      if (basename === "package.json") {
        hasPackageJson = true;

        try {
          const pkg = JSON.parse(content);
          const name = pkg.name || "Unknown";
          const version = pkg.version || "0.0.0";
          const scripts = pkg.scripts ? Object.keys(pkg.scripts) : [];
          const depCount = pkg.dependencies ? Object.keys(pkg.dependencies).length : 0;
          const devDepCount = pkg.devDependencies ? Object.keys(pkg.devDependencies).length : 0;
          const license = pkg.license || "Not specified";
          const engine = pkg.engines?.node || "Any";

          nodes.push({
            id: "doc-pkg",
            label: `${name}@${version}`,
            sublabel: `${depCount} deps, ${devDepCount} devDeps | License: ${license} | Node: ${engine}`,
            category: "compute",
            suggestedX: 0, suggestedY: 0,
            sourceRef: `${file.filename}:1`
          });

          // Scripts node
          if (scripts.length > 0) {
            nodes.push({
              id: "doc-scripts",
              label: "npm scripts",
              sublabel: scripts.slice(0, 5).join(", ") + (scripts.length > 5 ? ` +${scripts.length - 5} more` : ""),
              category: "compute",
              suggestedX: 0, suggestedY: 0,
              sourceRef: `${file.filename}:1`
            });
            edges.push({ from: "doc-pkg", to: "doc-scripts", label: "defines" });
          }

          // Warning: no test script
          if (!scripts.includes("test") || (pkg.scripts?.test && pkg.scripts.test.includes("no test specified"))) {
            warnings.push({ ruleId: "DOC-002", severity: "medium", title: "No test script defined in package.json", detail: "package.json has no working 'test' script. CI/CD pipelines typically depend on `npm test` for quality gates.", sourceRef: `${file.filename}:1`, nodeIds: ["doc-pkg"] });
          }

          // Warning: no license
          if (!pkg.license) {
            warnings.push({ ruleId: "DOC-003", severity: "low", title: "No license specified in package.json", detail: "Missing license field. Open-source consumers cannot determine usage rights.", sourceRef: `${file.filename}:1`, nodeIds: ["doc-pkg"] });
          }

        } catch (err) {
          parseErrors.push(`Failed to parse package.json: ${(err as Error).message}`);
          nodes.push({ id: "doc-pkg", label: "package.json", sublabel: "Parse error — invalid JSON", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: `${file.filename}:1` });
        }
      }

      // ── README.md ──
      if (basename === "readme.md" || basename === "readme") {
        hasReadme = true;

        const lines = content.split("\n");
        const headings = lines.filter(l => l.startsWith("#")).length;
        const hasSetup = content.toLowerCase().includes("install") || content.toLowerCase().includes("setup") || content.toLowerCase().includes("getting started");
        const hasBadges = content.includes("![") || content.includes("badge");
        const wordCount = content.split(/\s+/).length;

        const qualityParts: string[] = [];
        if (hasBadges) qualityParts.push("Badges");
        if (hasSetup) qualityParts.push("Setup guide");
        qualityParts.push(`${headings} sections, ~${wordCount} words`);

        nodes.push({
          id: "doc-readme",
          label: "README.md",
          sublabel: qualityParts.join(" | "),
          category: "ingress",
          suggestedX: 0, suggestedY: 0,
          sourceRef: `${file.filename}:1`
        });

        if (!hasSetup) {
          warnings.push({ ruleId: "DOC-004", severity: "medium", title: "README lacks setup/installation instructions", detail: "README.md does not contain 'install', 'setup', or 'getting started' sections. New contributors will struggle to onboard.", sourceRef: `${file.filename}:1`, nodeIds: ["doc-readme"] });
        }
      }

      // ── Other docs ──
      if (basename.includes("contributing")) hasContributing = true;
      if (basename.includes("license")) hasLicense = true;
      if (basename.includes("changelog") || basename.includes("changes")) hasChangelog = true;
    }

    // Fallback if no docs found
    if (nodes.length === 0) {
      nodes.push({ id: "doc-missing", label: "Documentation", sublabel: "No documentation files detected", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "project:1" });
    }

    // ── Suggestions ──
    if (input.options.includeOptimizations) {
      if (!hasReadme) {
        suggestions.push({ icon: "📄", title: "Add a README.md file", detail: "No README detected. A well-structured README with setup instructions, architecture overview, and usage examples is essential for developer onboarding.", category: "reliability" });
      }
      if (!hasOpenAPI && hasPackageJson) {
        suggestions.push({ icon: "📋", title: "Add OpenAPI/Swagger specification", detail: "No API specification found. Document your endpoints with OpenAPI 3.0 for automated client generation, testing, and interactive documentation (Swagger UI).", category: "reliability" });
      }
      if (!hasContributing) {
        suggestions.push({ icon: "🤝", title: "Add CONTRIBUTING.md guide", detail: "No contributing guide found. Document coding standards, PR process, and development workflow to streamline team collaboration.", category: "reliability" });
      }
      if (!hasChangelog) {
        suggestions.push({ icon: "📝", title: "Maintain a CHANGELOG.md", detail: "No changelog found. Track notable changes per version following Keep a Changelog format for release transparency.", category: "reliability" });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "documentation",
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
