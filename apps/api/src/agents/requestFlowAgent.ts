import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@topos/shared";

export async function runAnsibleAgent(input: any) { return null; } // placeholder matching types if needed, not used.

export async function runRequestFlowAgent(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  const nodes: AgentNode[] = [];
  const edges: AgentEdge[] = [];
  const warnings: AgentWarning[] = [];
  const suggestions: AgentSuggestion[] = [];

  const format = input.format.toLowerCase();

  // 1. Generate Boot Lifecycle Sequence Nodes & Edges
  if (format === "laravel") {
    nodes.push(
      { id: "entry", label: "public/index.php", sublabel: "Laravel Boot Loader", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "public/index.php:1" },
      { id: "bootstrap", label: "bootstrap/app.php", sublabel: "Service Container Setup", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "bootstrap/app.php:1" },
      { id: "kernel", label: "app/Http/Kernel.php", sublabel: "HTTP Middleware Pipeline", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "app/Http/Kernel.php:1" },
      { id: "routing", label: "RouteServiceProvider", sublabel: "Controller Action Routing", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "app/Providers/RouteServiceProvider.php:1" },
      { id: "response", label: "HTTP Response", sublabel: "Send Output back to client", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "public/index.php:50" }
    );
  } else if (format === "express") {
    nodes.push(
      { id: "entry", label: "server.js", sublabel: "Express Entry Script", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:1" },
      { id: "bootstrap", label: "express() inst", sublabel: "Application Context creation", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:5" },
      { id: "kernel", label: "app.use() middleware", sublabel: "Global middleware execution", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:10" },
      { id: "routing", label: "app.get() controller", sublabel: "Route controllers routing", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:20" },
      { id: "response", label: "res.json() output", sublabel: "HTTP response returning", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:25" }
    );
  } else if (format === "django") {
    nodes.push(
      { id: "entry", label: "wsgi.py", sublabel: "WSGI Server Entry Handler", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "wsgi.py:1" },
      { id: "bootstrap", label: "settings.py", sublabel: "Context & DB configuration", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "settings.py:1" },
      { id: "kernel", label: "MIDDLEWARE hooks", sublabel: "Security & session middleware", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "settings.py:40" },
      { id: "routing", label: "urls.py", sublabel: "Root URL Resolver mapping", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "urls.py:1" },
      { id: "response", label: "views.py execution", sublabel: "HTTP Template view response", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "views.py:1" }
    );
  } else if (format === "springboot") {
    nodes.push(
      { id: "entry", label: "Main Application", sublabel: "@SpringBootApplication boot", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "Application.java:1" },
      { id: "bootstrap", label: "Spring Context", sublabel: "SpringApplication.run startup", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "Application.java:10" },
      { id: "kernel", label: "SecurityFilterChain", sublabel: "Servlet Filters & Security", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "SecurityConfig.java:1" },
      { id: "routing", label: "DispatcherServlet", sublabel: "Servlet Handler mappings", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "Application.java:15" },
      { id: "response", label: "@RestController", sublabel: "Controller endpoint response", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "Controller.java:1" }
    );
  } else if (format === "nestjs") {
    nodes.push(
      { id: "entry", label: "main.ts", sublabel: "NestFactory Entry Bootstrap", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "main.ts:1" },
      { id: "bootstrap", label: "app.module.ts", sublabel: "Dependency Injector compilation", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "app.module.ts:1" },
      { id: "kernel", label: "Guards & Interceptors", sublabel: "Nest lifecycle execution pipeline", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "main.ts:10" },
      { id: "routing", label: "@Controller() router", sublabel: "Controller Action mapping", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "app.controller.ts:1" },
      { id: "response", label: "Observable/JSON response", sublabel: "HTTP response serialization", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "app.controller.ts:15" }
    );
  } else if (format === "rails") {
    nodes.push(
      { id: "entry", label: "config.ru", sublabel: "Rack Web Server Entrypoint", category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "config.ru:1" },
      { id: "bootstrap", label: "config/boot.rb", sublabel: "Rails config and Environment load", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "config/boot.rb:1" },
      { id: "kernel", label: "Rack Middleware Stack", sublabel: "Session, Cookies & Static middlewares", category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "config/application.rb:1" },
      { id: "routing", label: "config/routes.rb", sublabel: "ActionDispatch Router resolution", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "config/routes.rb:1" },
      { id: "response", label: "ActionController Action", sublabel: "ActionView response rendering", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "app/controllers/application_controller.rb:1" }
    );
  }

  // Create flow execution edges
  if (nodes.length > 0) {
    edges.push(
      { from: "entry", to: "bootstrap", label: "loads" },
      { from: "bootstrap", to: "kernel", label: "initializes" },
      { from: "kernel", to: "routing", label: "resolves" },
      { from: "routing", to: "response", label: "executes" }
    );
  }

  // 2. Scan Files for Framework-specific Security Misconfigurations
  let hasHelmet = false;
  let hasCsurf = false;
  let hasValidationPipe = false;

  for (const file of input.files) {
    try {
      const content = file.content;
      const lines = content.split("\n");

      if (format === "laravel") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          // RF-LAR-001: App debug enabled
          if (/APP_DEBUG\s*=\s*true/i.test(line)) {
            warnings.push({
              ruleId: "RF-LAR-001",
              severity: "critical",
              title: "Laravel debug mode enabled in production",
              detail: "Laravel APP_DEBUG is set to true. Debug mode displays detailed error pages with stack traces containing secrets.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["bootstrap"],
              fixDiff: {
                before: line,
                after: "APP_DEBUG=false",
                language: "ini"
              }
            });
          }
          // RF-LAR-002: App key empty
          if (/APP_KEY\s*=\s*['"]?\s*['"]?$/i.test(line)) {
            warnings.push({
              ruleId: "RF-LAR-002",
              severity: "high",
              title: "Laravel application key missing",
              detail: "APP_KEY env variable is empty. Secure cryptographic operations require a 32-character key generated via php artisan key:generate.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["bootstrap"]
            });
          }
        });
      }

      if (format === "express") {
        if (content.includes("helmet")) hasHelmet = true;
        if (content.includes("csurf") || content.includes("express-csrf") || content.includes("csrf")) hasCsurf = true;

        lines.forEach((line, index) => {
          const lineNum = index + 1;
          if (line.includes("app.listen(") && !content.includes("helmet")) {
            // RF-EXP-002: Helmet missing
            warnings.push({
              ruleId: "RF-EXP-002",
              severity: "medium",
              title: "Helmet middleware missing in Express",
              detail: "Express application starts an HTTP server without loading Helmet middleware. Helmet sets security-related HTTP response headers.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["kernel"]
            });
          }
          if (line.includes("app.listen(") && !hasCsurf) {
            // RF-EXP-001: CSRF missing
            warnings.push({
              ruleId: "RF-EXP-001",
              severity: "high",
              title: "CSRF protection missing in Express.js",
              detail: "Express application does not register CSRF token validation middleware. Vulnerable to cross-site request forgery attacks.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["kernel"]
            });
          }
        });
      }

      if (format === "django") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          // RF-DJG-001: DEBUG=True
          if (/DEBUG\s*=\s*True/i.test(line)) {
            warnings.push({
              ruleId: "RF-DJG-001",
              severity: "critical",
              title: "Django debug mode enabled in production",
              detail: "Django settings define DEBUG = True. This exposes local server files, execution structures, and stack traces.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["bootstrap"],
              fixDiff: {
                before: line,
                after: "DEBUG = False",
                language: "python"
              }
            });
          }
          // RF-DJG-002: Wildcard hosts
          if (/ALLOWED_HOSTS\s*=\s*\[\s*['"]\*['"]\s*\]/i.test(line)) {
            warnings.push({
              ruleId: "RF-DJG-002",
              severity: "high",
              title: "Django ALLOWED_HOSTS contains wildcard",
              detail: "ALLOWED_HOSTS is set to ['*']. This permits requests from any domain, making the application vulnerable to HTTP Host Header attacks.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["bootstrap"]
            });
          }
        });
      }

      if (format === "springboot") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          // RF-SPR-001: permitAll
          if (line.includes("anyRequest().permitAll()")) {
            warnings.push({
              ruleId: "RF-SPR-001",
              severity: "high",
              title: "Insecure Spring Security filter chain permissions",
              detail: "Spring Security filter chain allows all requests explicitly via permitAll(). Add authorization parameters like authenticated().",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["kernel"]
            });
          }
          // RF-SPR-002: H2 console enabled
          if (/h2\.console\.enabled\s*=\s*true/i.test(line)) {
            warnings.push({
              ruleId: "RF-SPR-002",
              severity: "medium",
              title: "H2 Database Console enabled",
              detail: "In-memory H2 database console is enabled in configurations. Disable this console in production to prevent DB query execution.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["bootstrap"],
              fixDiff: {
                before: line,
                after: "spring.h2.console.enabled=false",
                language: "properties"
              }
            });
          }
        });
      }

      if (format === "nestjs") {
        if (content.includes("ValidationPipe")) hasValidationPipe = true;

        lines.forEach((line, index) => {
          const lineNum = index + 1;
          // RF-NST-001: unrestricted CORS
          if (line.includes("enableCors(") && (line.includes("origin: '*'") || line.includes("cors: true"))) {
            warnings.push({
              ruleId: "RF-NST-001",
              severity: "medium",
              title: "NestJS CORS enabled with unrestricted origins",
              detail: "CORS is set to wildcard '*' or enabled globally without restrictions. Restrict CORS access to explicitly allowed domains.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["kernel"]
            });
          }
          // RF-NST-002: missing global validation pipe
          if (line.includes("NestFactory.create") && !hasValidationPipe) {
            warnings.push({
              ruleId: "RF-NST-002",
              severity: "high",
              title: "NestJS Global Validation Pipe not registered",
              detail: "NestJS application bootstraps without calling useGlobalPipes(new ValidationPipe()). DTO validations will not run.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["kernel"]
            });
          }
        });
      }

      if (format === "rails") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          // RF-RLS-001: hardcoded secret_key_base
          if (/secret_key_base\s*=\s*['"][a-f0-9]{32,}['"]/i.test(line)) {
            warnings.push({
              ruleId: "RF-RLS-001",
              severity: "critical",
              title: "Hardcoded secret_key_base credentials in Rails",
              detail: "secret_key_base is configured with a hardcoded string. Session cookies could be forged if this key is leaked.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["bootstrap"]
            });
          }
          // RF-RLS-002: disabled hosts filter
          if (line.includes("config.hosts.clear") || line.includes("config.hosts = nil")) {
            warnings.push({
              ruleId: "RF-RLS-002",
              severity: "high",
              title: "Rails Host Authorization disabled",
              detail: "Host authorization filters are cleared. Application is vulnerable to DNS Rebinding and HTTP Host Header attacks.",
              sourceRef: `${file.filename}:${lineNum}`,
              nodeIds: ["kernel"]
            });
          }
        });
      }

    } catch (err: any) {
      parseErrors.push(`Failed to parse file ${file.filename}: ${err.message}`);
    }
  }

  // Add default optimization suggestion
  if (input.options.includeOptimizations && nodes.length > 0) {
    suggestions.push({
      icon: "⚡",
      title: "Optimize Middleware Stack",
      detail: "Clean up unused routes and reduce middleware layers in the boot cycle to lower request response times.",
      category: "performance"
    });
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: input.format,
    nodes,
    edges,
    warnings,
    suggestions,
    metadata: {
      confidence: 0.9,
      parseErrors,
      truncated: false,
      durationMs
    }
  };
}
