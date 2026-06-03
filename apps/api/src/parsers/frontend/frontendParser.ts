import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@viewsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runFrontendParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [];
  let suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.viewsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Viewsys Frontend Architecture Intelligence Parser. Your job is deep, expert-level analysis of frontend codebases.

PHASE 1 — Framework & Build Detection:
- Identify the EXACT framework: React 18+ (with hooks), Next.js 14+ (App Router vs Pages Router), Vue 3 (Composition API vs Options API), Angular 17+, Svelte 5, Solid.js, Remix, Astro, Qwik.
- Identify the build system: Vite, Webpack 5, Turbopack, esbuild, Parcel, Rollup.
- Identify the package manager from lockfiles: npm (package-lock.json), yarn (yarn.lock), pnpm (pnpm-lock.yaml), bun (bun.lockb).
- Identify TypeScript vs JavaScript usage.

PHASE 2 — Architecture & Design Pattern Recognition:
- State management: Redux Toolkit, Zustand, Jotai, Recoil, MobX, Pinia, ngrx, Angular Signals, Context API (createContext), XState.
- Routing strategy: React Router (v5 vs v6), file-based routing (Next.js/Nuxt), hash routing, history-based, nested routes, dynamic routes.
- Data fetching patterns: React Query / TanStack Query, SWR, Apollo Client, URQL, RTK Query, server components (RSC), tRPC client.
- Component patterns: Atomic Design (atoms/molecules/organisms), Compound Components, Render Props, Higher-Order Components (HOCs), Custom Hooks (use* pattern), Container/Presenter, Controlled vs Uncontrolled.
- CSS strategy: CSS Modules, Styled Components, Tailwind CSS (with version), Emotion, vanilla-extract, CSS-in-JS, SCSS/SASS, Chakra UI, MUI/Material UI, Ant Design.

PHASE 3 — Function-Level Workflow Mapping:
- Map every exported component, hook, utility, and page as a node.
- Trace call chains: Page Component → Custom Hook → API client call → State update.
- Map the page routing tree: / → /dashboard → /settings → /profile.
- Identify form handling: React Hook Form, Formik, native forms.
- Identify auth flows: login page → auth context → protected routes → token refresh.

PHASE 4 — Security Audit:
- XSS vectors: dangerouslySetInnerHTML, innerHTML, unsanitized user input rendering.
- Token storage: localStorage vs sessionStorage vs cookies (HttpOnly). Flag localStorage for JWTs.
- API key exposure: hardcoded keys in source, .env variables without NEXT_PUBLIC_ prefix incorrectly exposed, VITE_ prefix exposure.
- CSRF protection: SameSite cookie attributes, anti-CSRF token presence.
- Content Security Policy: meta tags or helmet configuration.
- Dependency vulnerabilities: outdated React versions, known CVE packages.

Return a valid JSON object matching the Viewsys AgentOutput schema:
{
  "nodes": [
    { 
      "id": "fe-...", 
      "label": "...", 
      "sublabel": "React 18 | Vite | TypeScript", 
      "category": "ingress|compute|security|network|monitor", 
      "sourceRef": "file:line",
      "description": "Short explanation of this node's architectural purpose and responsibility",
      "framework": "React v18.3.1 (Next.js App Router)",
      "designPatterns": ["Context API", "Custom Hooks", "Container/Presenter"],
      "dbOrms": ["Zustand State", "TanStack Query"],
      "authSecurity": ["localStorage token storage", "SameSite Cookies"]
    }
  ],
  "edges": [
    { "from": "fe-...", "to": "fe-...", "label": "renders|calls|queries|subscribes|provides|navigates|imports" }
  ],
  "warnings": [
    { "ruleId": "FE-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["fe-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

IMPORTANT: Set detailed, accurate values for "framework", "designPatterns", "dbOrms", and "authSecurity" array fields for each node to enable advanced UI analysis. Ensure you prefix all node IDs with 'fe-' and link any warnings to the created node IDs.`;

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

    // Aggregate all file content for global detection
    const allContent = input.files.map(f => f.content).join("\n");
    const allFilenames = input.files.map(f => f.filename.toLowerCase());

    // ── Framework Detection ──
    let framework = "Unknown";
    let frameworkDetail = "";
    if (allContent.includes("next/") || allContent.includes("getServerSideProps") || allContent.includes("getStaticProps") || allContent.includes("NextResponse") || allFilenames.some(f => f.includes("next.config"))) {
      framework = "Next.js";
      frameworkDetail = allContent.includes("app/layout") || allContent.includes("app/page") ? "App Router" : "Pages Router";
    } else if (allContent.includes("createApp") && allContent.includes("vue")) {
      framework = "Vue 3";
      frameworkDetail = allContent.includes("setup()") || allContent.includes("<script setup") ? "Composition API" : "Options API";
    } else if (allContent.includes("@Component") && allContent.includes("@NgModule")) {
      framework = "Angular";
      frameworkDetail = allContent.includes("standalone: true") ? "Standalone Components" : "Module-based";
    } else if (allContent.includes("$:") && allFilenames.some(f => f.endsWith(".svelte"))) {
      framework = "Svelte";
      frameworkDetail = allContent.includes("$state") ? "Svelte 5 Runes" : "Svelte 4";
    } else if (allContent.includes("createSignal") || allContent.includes("solid-js")) {
      framework = "Solid.js";
      frameworkDetail = "Fine-grained Reactivity";
    } else if (allContent.includes("React") || allContent.includes("useState") || allContent.includes("useEffect") || allContent.includes("jsx") || allFilenames.some(f => f.endsWith(".tsx") || f.endsWith(".jsx"))) {
      framework = "React";
      frameworkDetail = allContent.includes("use ") || allContent.includes("useActionState") ? "React 19+" : "React 18+";
    }

    // ── Build Tool Detection ──
    let buildTool = "Unknown";
    if (allContent.includes("vite") || allFilenames.some(f => f.includes("vite.config"))) {
      buildTool = "Vite";
    } else if (allContent.includes("webpack") || allFilenames.some(f => f.includes("webpack.config"))) {
      buildTool = "Webpack";
    } else if (allContent.includes("turbopack")) {
      buildTool = "Turbopack";
    } else if (allContent.includes("esbuild")) {
      buildTool = "esbuild";
    } else if (allContent.includes("parcel")) {
      buildTool = "Parcel";
    }

    let detectedFramework = "";
    const detectedPatterns: string[] = [];
    const detectedDbOrms: string[] = [];
    const detectedAuthSecurity: string[] = [];

    // Parse package.json (Frontend)
    const packageJsonFile = input.files.find(f => f.filename.endsWith("package.json"));
    if (packageJsonFile) {
      try {
        const pkg = JSON.parse(packageJsonFile.content);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        
        // Frameworks
        if (deps["next"]) {
          detectedFramework = `Next.js ${deps["next"]}`;
          detectedPatterns.push("Server-Side Rendering (SSR)", "File-based Routing");
        } else if (deps["react"]) {
          detectedFramework = `React ${deps["react"]}`;
          detectedPatterns.push("Component Architecture", "Virtual DOM");
        } else if (deps["vue"]) {
          detectedFramework = `Vue.js ${deps["vue"]}`;
          detectedPatterns.push("SFC Architecture", "Reactivity Model");
        } else if (deps["@angular/core"]) {
          detectedFramework = `Angular ${deps["@angular/core"]}`;
          detectedPatterns.push("RxJS Observables", "Module-based / Standalone DI");
        } else if (deps["svelte"]) {
          detectedFramework = `Svelte ${deps["svelte"]}`;
          detectedPatterns.push("Compile-time Framework", "Reactive Declarations");
        } else if (deps["solid-js"]) {
          detectedFramework = `Solid.js ${deps["solid-js"]}`;
          detectedPatterns.push("Fine-grained Reactivity");
        }

        // Build tools
        if (deps["vite"]) detectedPatterns.push("Vite Build System");
        if (deps["webpack"]) detectedPatterns.push("Webpack Bundling");

        // State Managers
        if (deps["@reduxjs/toolkit"] || deps["redux"]) detectedDbOrms.push(`Redux Toolkit ${deps["@reduxjs/toolkit"] || ""}`);
        if (deps["zustand"]) detectedDbOrms.push(`Zustand ${deps["zustand"]}`);
        if (deps["jotai"]) detectedDbOrms.push(`Jotai ${deps["jotai"]}`);
        if (deps["recoil"]) detectedDbOrms.push(`Recoil ${deps["recoil"]}`);
        if (deps["mobx"]) detectedDbOrms.push(`MobX ${deps["mobx"]}`);
        if (deps["pinia"]) detectedDbOrms.push(`Pinia ${deps["pinia"]}`);

        // Data Fetching
        if (deps["@tanstack/react-query"] || deps["react-query"]) detectedDbOrms.push("TanStack Query");
        if (deps["swr"]) detectedDbOrms.push("SWR data fetching");
        if (deps["@apollo/client"]) detectedDbOrms.push("Apollo GraphQL");
        if (deps["axios"]) detectedDbOrms.push("Axios HTTP Client");

        // CSS & styling
        if (deps["tailwindcss"]) detectedPatterns.push("Tailwind CSS Styling");
        if (deps["styled-components"]) detectedPatterns.push("Styled Components");
        if (deps["@emotion/react"]) detectedPatterns.push("Emotion CSS-in-JS");
        if (deps["@mui/material"]) detectedPatterns.push("Material UI Components");
        if (deps["@chakra-ui/react"]) detectedPatterns.push("Chakra UI Components");
        if (deps["antd"]) detectedPatterns.push("Ant Design Components");

        // Auth
        if (deps["auth0-js"] || deps["@auth0/auth0-react"]) detectedAuthSecurity.push("Auth0 Integration");
        if (deps["@clerk/nextjs"] || deps["@clerk/clerk-react"]) detectedAuthSecurity.push("Clerk Auth");
        if (deps["firebase"]) detectedAuthSecurity.push("Firebase Auth");
        if (deps["next-auth"] || deps["@auth/core"]) detectedAuthSecurity.push("NextAuth / Auth.js");
      } catch (e) {}
    }

    // ── State Management Detection ──
    let stateManager = "";
    if (allContent.includes("configureStore") || allContent.includes("createSlice") || allContent.includes("@reduxjs/toolkit")) {
      stateManager = "Redux Toolkit";
    } else if (allContent.includes("zustand") || allContent.includes("create(") && allContent.includes("set(")) {
      stateManager = "Zustand";
    } else if (allContent.includes("atom(") && allContent.includes("jotai")) {
      stateManager = "Jotai";
    } else if (allContent.includes("RecoilRoot") || allContent.includes("useRecoilState")) {
      stateManager = "Recoil";
    } else if (allContent.includes("observable") && allContent.includes("mobx")) {
      stateManager = "MobX";
    } else if (allContent.includes("createPinia") || allContent.includes("defineStore")) {
      stateManager = "Pinia";
    } else if (allContent.includes("createContext") && allContent.includes("useContext")) {
      stateManager = "Context API";
    } else if (allContent.includes("@ngrx/store")) {
      stateManager = "NgRx";
    }

    // ── Routing Detection ──
    let router = "";
    if (allContent.includes("react-router") || allContent.includes("BrowserRouter") || allContent.includes("useNavigate") || allContent.includes("<Route")) {
      router = "React Router v6";
    } else if (allContent.includes("vue-router") || allContent.includes("createRouter")) {
      router = "Vue Router";
    } else if (allContent.includes("@angular/router")) {
      router = "Angular Router";
    } else if (framework === "Next.js") {
      router = "File-based Routing";
    }

    // ── Data Fetching Detection ──
    let dataFetching = "";
    if (allContent.includes("@tanstack/react-query") || allContent.includes("useQuery") && allContent.includes("queryClient")) {
      dataFetching = "TanStack Query";
    } else if (allContent.includes("useSWR") || allContent.includes("swr")) {
      dataFetching = "SWR";
    } else if (allContent.includes("ApolloProvider") || allContent.includes("useQuery") && allContent.includes("gql")) {
      dataFetching = "Apollo GraphQL";
    } else if (allContent.includes("createApi") && allContent.includes("fetchBaseQuery")) {
      dataFetching = "RTK Query";
    } else if (allContent.includes("trpc") || allContent.includes("createTRPCClient")) {
      dataFetching = "tRPC";
    } else if (allContent.includes("axios")) {
      dataFetching = "Axios";
    } else if (allContent.includes("fetch(")) {
      dataFetching = "Fetch API";
    }

    // ── CSS Strategy Detection ──
    let cssStrategy = "";
    if (allContent.includes("tailwindcss") || allContent.includes("tailwind.config") || allFilenames.some(f => f.includes("tailwind"))) {
      cssStrategy = "Tailwind CSS";
    } else if (allContent.includes("styled-components") || allContent.includes("styled.")) {
      cssStrategy = "Styled Components";
    } else if (allContent.includes("@emotion") || allContent.includes("css``")) {
      cssStrategy = "Emotion";
    } else if (allContent.includes("@mui/material") || allContent.includes("@material-ui")) {
      cssStrategy = "Material UI";
    } else if (allContent.includes("@chakra-ui")) {
      cssStrategy = "Chakra UI";
    } else if (allContent.includes("antd") || allContent.includes("ant-design")) {
      cssStrategy = "Ant Design";
    } else if (allFilenames.some(f => f.includes(".module.css") || f.includes(".module.scss"))) {
      cssStrategy = "CSS Modules";
    } else if (allFilenames.some(f => f.endsWith(".scss") || f.endsWith(".sass"))) {
      cssStrategy = "SCSS/SASS";
    }

    // ── TypeScript Detection ──
    const usesTypeScript = allFilenames.some(f => f.endsWith(".ts") || f.endsWith(".tsx")) || allFilenames.some(f => f.includes("tsconfig"));
    const langLabel = usesTypeScript ? "TypeScript" : "JavaScript";

    // ── Build Composite Sublabel ──
    const sublabelParts = [framework + (frameworkDetail ? ` (${frameworkDetail})` : "")];
    if (buildTool !== "Unknown") sublabelParts.push(buildTool);
    sublabelParts.push(langLabel);
    const techStack = sublabelParts.join(" | ");

    const stateParts: string[] = [];
    if (stateManager) stateParts.push(stateManager);
    if (dataFetching) stateParts.push(dataFetching);
    if (cssStrategy) stateParts.push(cssStrategy);
    const stackDetails = stateParts.length > 0 ? stateParts.join(" · ") : "Basic Frontend";

    // ── Create Nodes ──
    nodes.push(
      { id: "fe-entry", label: framework === "Next.js" ? "Next.js App" : "index.html", sublabel: techStack, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "index.html:1" },
      { id: "fe-app", label: "App Root", sublabel: `Main Component | ${stackDetails}`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "src/App.tsx:1" },
    );

    // Router node
    if (router) {
      nodes.push({ id: "fe-router", label: router, sublabel: "Client-side Navigation", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "src/routes:1" });
      edges.push({ from: "fe-app", to: "fe-router", label: "provides" });
    }

    // State management node
    if (stateManager) {
      nodes.push({ id: "fe-state", label: stateManager, sublabel: `Global State Management`, category: "storage", suggestedX: 0, suggestedY: 0, sourceRef: "src/store:1" });
      edges.push({ from: "fe-app", to: "fe-state", label: "manages" });
    }

    // Data fetching node
    if (dataFetching) {
      nodes.push({ id: "fe-data", label: dataFetching, sublabel: "Server Data Synchronization", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "src/api:1" });
      edges.push({ from: "fe-app", to: "fe-data", label: "queries" });
    }

    edges.push({ from: "fe-entry", to: "fe-app", label: "mounts" });

    // ── Scan for actual components, hooks, pages ──
    let pageCount = 0;
    let componentCount = 0;
    let hookCount = 0;
    const detectedHooks: string[] = [];
    const detectedPages: string[] = [];

    for (const file of input.files) {
      const content = file.content;
      const filename = file.filename.toLowerCase();

      // Detect custom hooks (use* pattern)
      const hookMatches = content.match(/export\s+(?:default\s+)?function\s+(use[A-Z]\w+)/g);
      if (hookMatches) {
        hookMatches.forEach(m => {
          const name = m.match(/function\s+(use[A-Z]\w+)/)?.[1];
          if (name && !detectedHooks.includes(name)) {
            detectedHooks.push(name);
            hookCount++;
          }
        });
      }

      // Detect page/route components
      if (filename.includes("page") || filename.includes("pages/") || filename.includes("views/") || filename.includes("screens/")) {
        const pageMatch = content.match(/export\s+(?:default\s+)?function\s+(\w+)/);
        const pageName = pageMatch?.[1] || file.filename.split("/").pop()?.replace(/\.\w+$/, "") || "Page";
        if (!detectedPages.includes(pageName)) {
          detectedPages.push(pageName);
          pageCount++;
        }
      }

      // Count component exports
      const componentExports = content.match(/export\s+(?:default\s+)?(?:function|const)\s+[A-Z]\w+/g);
      if (componentExports) {
        componentCount += componentExports.length;
      }
    }

    // Add detected hooks as nodes (up to 5)
    detectedHooks.slice(0, 5).forEach((hookName, i) => {
      const hookId = `fe-hook-${i}`;
      nodes.push({ id: hookId, label: hookName, sublabel: "Custom Hook", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: `hooks/${hookName}.ts:1` });
      edges.push({ from: "fe-app", to: hookId, label: "uses" });
    });

    // Add detected pages as nodes (up to 5)
    detectedPages.slice(0, 5).forEach((pageName, i) => {
      const pageId = `fe-page-${i}`;
      nodes.push({ id: pageId, label: pageName, sublabel: "Page / View Component", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: `pages/${pageName}:1` });
      if (router) {
        edges.push({ from: "fe-router", to: pageId, label: "renders" });
      } else {
        edges.push({ from: "fe-app", to: pageId, label: "renders" });
      }
    });

    // ── Security Rule Scans ──
    for (const file of input.files) {
      const content = file.content;
      const lines = content.split("\n");

      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // FE-001: localStorage token storage
        if (line.includes("localStorage.setItem") && (line.includes("token") || line.includes("jwt") || line.includes("session") || line.includes("auth"))) {
          warnings.push({
            ruleId: "FE-001",
            severity: "medium",
            title: "Sensitive tokens stored in localStorage",
            detail: "Tokens (JWT, sessions) stored in localStorage are vulnerable to Cross-Site Scripting (XSS) attacks. Consider secure HttpOnly cookies instead.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: ["fe-app"]
          });
        }

        // FE-002: Insecure raw HTTP URL
        if (line.includes("http://") && !line.includes("localhost") && !line.includes("127.0.0.1") && !line.trimStart().startsWith("//") && !line.trimStart().startsWith("*")) {
          warnings.push({
            ruleId: "FE-002",
            severity: "high",
            title: "Insecure HTTP connection",
            detail: "Frontend references insecure HTTP endpoint. Communication is vulnerable to interception and MITM attacks.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: ["fe-entry"],
            fixDiff: {
              before: line,
              after: line.replace("http://", "https://"),
              language: "typescript"
            }
          });
        }

        // FE-003: dangerouslySetInnerHTML XSS risk
        if (line.includes("dangerouslySetInnerHTML")) {
          warnings.push({
            ruleId: "FE-003",
            severity: "high",
            title: "XSS risk via dangerouslySetInnerHTML",
            detail: "Using dangerouslySetInnerHTML injects raw HTML into the DOM. If user input is not sanitized with DOMPurify or similar, this creates a Cross-Site Scripting (XSS) vector.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: ["fe-app"]
          });
        }

        // FE-004: Hardcoded API keys
        if (/(['"])(AIza[0-9A-Za-z_-]{35}|sk-[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})\1/.test(line)) {
          warnings.push({
            ruleId: "FE-004",
            severity: "critical",
            title: "Hardcoded API key found in frontend source",
            detail: "A sensitive API key is hardcoded in the frontend bundle. This key will be visible to any user inspecting the JavaScript source.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: ["fe-app"]
          });
        }

        // FE-005: .env exposure in client bundle
        if (line.includes("process.env.") && !line.includes("NEXT_PUBLIC_") && !line.includes("VITE_") && !line.includes("REACT_APP_") && !line.trimStart().startsWith("//")) {
          warnings.push({
            ruleId: "FE-005",
            severity: "medium",
            title: "Server-side env variable referenced in client code",
            detail: "process.env variable without client-safe prefix (NEXT_PUBLIC_, VITE_, REACT_APP_) will be undefined in the browser bundle or may leak server secrets if misconfigured.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: ["fe-app"]
          });
        }

        // FE-006: innerHTML usage
        if (line.includes(".innerHTML") && !line.includes("dangerouslySetInnerHTML")) {
          warnings.push({
            ruleId: "FE-006",
            severity: "medium",
            title: "Direct innerHTML assignment detected",
            detail: "Direct DOM innerHTML manipulation bypasses framework sanitization and can introduce XSS vulnerabilities.",
            sourceRef: `${file.filename}:${lineNum}`,
            nodeIds: ["fe-app"]
          });
        }
      });
    }

    // ── Optimization Suggestions ──
    if (input.options.includeOptimizations) {
      suggestions.push({
        icon: "⚡",
        title: "Code-Splitting for Frontend routes",
        detail: `Implement React.lazy/Suspense (or dynamic imports) to lazy-load ${pageCount > 0 ? pageCount + ' detected page' : 'route'} chunks, reducing initial bundle size by up to 35%.`,
        category: "performance"
      });

      if (!stateManager && componentCount > 10) {
        suggestions.push({
          icon: "📦",
          title: "Consider dedicated state management",
          detail: `${componentCount} components detected without centralized state. Consider Zustand or Redux Toolkit for predictable state management at scale.`,
          category: "reliability"
        });
      }

      if (hookCount > 0) {
        suggestions.push({
          icon: "🧩",
          title: `${hookCount} custom hook(s) detected — well-structured`,
          detail: `Custom hooks (${detectedHooks.slice(0, 3).join(", ")}${hookCount > 3 ? "..." : ""}) indicate good separation of concerns. Ensure hooks are tested independently.`,
          category: "reliability"
        });
      }
    }

    // Set tech stack details on the generated nodes
    nodes.forEach(n => {
      n.framework = detectedFramework || undefined;
      n.designPatterns = detectedPatterns.length > 0 ? Array.from(new Set(detectedPatterns)) : undefined;
      n.dbOrms = detectedDbOrms.length > 0 ? Array.from(new Set(detectedDbOrms)) : undefined;
      n.authSecurity = detectedAuthSecurity.length > 0 ? Array.from(new Set(detectedAuthSecurity)) : undefined;
      n.description = `Frontend application component representing '${n.label}' in the UI hierarchy.`;
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "frontend",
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
