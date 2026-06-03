import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@viewsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runAnsibleAgent(input: any) { return null; } // placeholder matching types if needed, not used.

export async function runRequestFlowParser(input: AgentInput): Promise<AgentOutput> {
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
      const systemPrompt = `You are the Viewsys Backend Architecture Intelligence Parser. Perform deep, expert-level analysis of backend application source code (${input.format}).

PHASE 1 — Framework & Runtime Detection:
- Identify the EXACT framework and version indicators: Express.js (v4/v5), Koa, Fastify, Hapi, NestJS (with modules), Django (with DRF), Flask, FastAPI, Spring Boot (with version), Rails 7+, Laravel 10+, Go Gin/Echo/Fiber, ASP.NET Core, Phoenix/Elixir.
- Identify runtime: Node.js, Python, JVM (Java/Kotlin), Ruby, PHP, Go, .NET.
- Identify TypeScript vs JavaScript if Node.js.

PHASE 2 — Design Pattern Recognition:
- Architecture style: MVC, MVVM, Clean Architecture (Hexagonal/Ports & Adapters), CQRS, Event Sourcing, Microservices, Monolith, Modular Monolith, Serverless.
- DI patterns: Constructor injection, Property injection, NestJS module system, Spring IoC/Autowired, Laravel Service Container.
- Data access patterns: Repository Pattern, Active Record (Rails/Eloquent), Data Mapper (TypeORM), DAO, Unit of Work, Prisma Client, Sequelize models.
- Service patterns: Service Layer, Facade, Mediator (MediatR), Command/Query separation, Saga, Strategy, Observer, Pub/Sub.
- Middleware patterns: Chain of Responsibility, Pipeline, Guard/Interceptor (NestJS), Filter (Spring), Before/After actions (Rails).

PHASE 3 — Endpoint & Workflow Mapping:
- Map EVERY HTTP endpoint as a node: method (GET/POST/PUT/DELETE), path, handler function name.
- Trace the complete request lifecycle: Client → Middleware → Guard → Controller → Service → Repository → Database.
- Map the dependency injection graph: which services are injected into which controllers.
- Identify background job processors: Bull/BullMQ, Celery, Sidekiq, Quartz, Hangfire.
- Identify WebSocket/real-time handlers if present.
- Identify scheduled tasks/cron jobs.

PHASE 4 — Auth & Security Analysis:
- Auth strategy: JWT (stateless), Session-based (stateful with Redis/DB), OAuth2 (Authorization Code/Client Credentials), SAML, API Keys, mTLS, Basic Auth.
- Password hashing: bcrypt, argon2, scrypt, PBKDF2 — flag if plaintext or MD5/SHA1.
- Rate limiting: express-rate-limit, Django throttling, Spring @RateLimiter, rack-attack.
- Input validation: class-validator (NestJS), Joi, Zod, marshmallow, Spring @Valid, Laravel Form Requests.
- SQL injection prevention: parameterized queries, ORM usage, raw SQL with string concatenation.
- CORS configuration: restrictive vs permissive origins.
- Secret management: hardcoded secrets, env variable usage, vault integration.

Return a valid JSON object matching the Viewsys AgentOutput schema:
{
  "nodes": [
    { 
      "id": "node-id", 
      "label": "...", 
      "sublabel": "Express.js | MVC | Repository Pattern", 
      "category": "compute|storage|network|database|ingress|queue|monitor|security", 
      "sourceRef": "file:line",
      "description": "Short explanation of this node's architectural purpose and responsibility",
      "framework": "Express.js v4.19.2 (Node.js)",
      "designPatterns": ["MVC", "Middleware Pipeline", "Repository Pattern"],
      "dbOrms": ["Sequelize ORM", "PostgreSQL"],
      "authSecurity": ["JWT (Stateless)", "Helmet Headers", "CORS Enabled"]
    }
  ],
  "edges": [
    { "from": "...", "to": "...", "label": "executes|calls|inherits|injects|validates|queries|publishes|subscribes" }
  ],
  "warnings": [
    { "ruleId": "RF-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

IMPORTANT: Set detailed, accurate values for "framework", "designPatterns", "dbOrms", and "authSecurity" array fields for each node to enable advanced UI analysis. Map workflow call chains using edge connections and identify design patterns in the sublabels.`;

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

  const format = input.format.toLowerCase();
  const allContent = input.files.map(f => f.content).join("\n");

  // ── ORM / Data Access Detection ──
  let orm = "";
  if (allContent.includes("sequelize") || allContent.includes("Sequelize")) orm = "Sequelize";
  else if (allContent.includes("TypeORM") || allContent.includes("typeorm") || allContent.includes("@Entity")) orm = "TypeORM";
  else if (allContent.includes("prisma") || allContent.includes("PrismaClient")) orm = "Prisma";
  else if (allContent.includes("mongoose") || allContent.includes("Schema(")) orm = "Mongoose";
  else if (allContent.includes("Eloquent") || allContent.includes("extends Model")) orm = "Eloquent ORM";
  else if (allContent.includes("ActiveRecord") || allContent.includes("has_many") || allContent.includes("belongs_to")) orm = "ActiveRecord";
  else if (allContent.includes("@Entity") || allContent.includes("@Repository") || allContent.includes("JpaRepository")) orm = "JPA/Hibernate";
  else if (allContent.includes("models.Model") || allContent.includes("django.db")) orm = "Django ORM";

  // ── Auth Strategy Detection ──
  let authStrategy = "";
  if (allContent.includes("jsonwebtoken") || allContent.includes("jwt.sign") || allContent.includes("jwt.verify") || allContent.includes("JwtModule") || allContent.includes("JwtService")) authStrategy = "JWT (Stateless)";
  else if (allContent.includes("express-session") || allContent.includes("session(") || allContent.includes("req.session")) authStrategy = "Session-based (Stateful)";
  else if (allContent.includes("passport") || allContent.includes("Passport")) authStrategy = "Passport.js";
  else if (allContent.includes("OAuth2") || allContent.includes("oauth2") || allContent.includes("authorization_code")) authStrategy = "OAuth2";
  else if (allContent.includes("bcrypt") || allContent.includes("argon2") || allContent.includes("password_hash")) authStrategy = "Password Auth";

  // ── Middleware Detection ──
  const middlewares: string[] = [];
  if (allContent.includes("helmet")) middlewares.push("Helmet");
  if (allContent.includes("cors") || allContent.includes("CORS")) middlewares.push("CORS");
  if (allContent.includes("rate-limit") || allContent.includes("rateLimit") || allContent.includes("throttle")) middlewares.push("Rate Limiter");
  if (allContent.includes("morgan") || allContent.includes("express-winston")) middlewares.push("Request Logger");
  if (allContent.includes("body-parser") || allContent.includes("express.json")) middlewares.push("Body Parser");
  if (allContent.includes("compression")) middlewares.push("Compression");
  if (allContent.includes("cookie-parser")) middlewares.push("Cookie Parser");

  // ── Design Pattern Detection ──
  const patterns: string[] = [];
  if (allContent.includes("Repository") && (allContent.includes("Service") || allContent.includes("service"))) patterns.push("Repository Pattern");
  if (allContent.includes("@Controller") || allContent.includes("Controller") && allContent.includes("Route")) patterns.push("MVC");
  if (allContent.includes("@Injectable") || allContent.includes("@Inject") || allContent.includes("@Autowired")) patterns.push("Dependency Injection");
  if (allContent.includes("Factory") && allContent.includes("create")) patterns.push("Factory Pattern");
  if (allContent.includes("Singleton") || allContent.includes("getInstance")) patterns.push("Singleton");
  if (allContent.includes("Observer") || allContent.includes("EventEmitter") || allContent.includes("on(") && allContent.includes("emit(")) patterns.push("Observer/EventEmitter");
  if (allContent.includes("Middleware") || allContent.includes("middleware")) patterns.push("Middleware Chain");

  // ── Validation Detection ──
  let validator = "";
  if (allContent.includes("class-validator") || allContent.includes("IsString") || allContent.includes("IsNotEmpty")) validator = "class-validator";
  else if (allContent.includes("Joi.") || allContent.includes("joi")) validator = "Joi";
  else if (allContent.includes("zod") || allContent.includes("z.object")) validator = "Zod";
  else if (allContent.includes("@Valid") || allContent.includes("@RequestBody")) validator = "Spring @Valid";
  else if (allContent.includes("marshmallow") || allContent.includes("Schema(")) validator = "Marshmallow";

  let detectedFramework = "";
  const detectedPatterns = [...patterns];
  const detectedDbOrms = orm ? [orm] : [];
  const detectedAuthSecurity = authStrategy ? [authStrategy] : [];
  
  middlewares.forEach(m => {
    if (!detectedAuthSecurity.includes(m)) detectedAuthSecurity.push(m);
  });

  // Parse package.json (Node.js)
  const packageJsonFile = input.files.find(f => f.filename.endsWith("package.json"));
  if (packageJsonFile) {
    try {
      const pkg = JSON.parse(packageJsonFile.content);
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps["@nestjs/core"]) {
        detectedFramework = `NestJS ${deps["@nestjs/core"]}`;
        detectedPatterns.push("Dependency Injection", "Modular Architecture", "Decorators");
      } else if (deps["express"]) {
        detectedFramework = `Express.js ${deps["express"]}`;
        detectedPatterns.push("MVC", "Middleware Pipeline");
      } else if (deps["fastify"]) {
        detectedFramework = `Fastify ${deps["fastify"]}`;
        detectedPatterns.push("Schema-based Routing", "Plugins");
      } else if (deps["koa"]) {
        detectedFramework = `Koa ${deps["koa"]}`;
        detectedPatterns.push("Middleware Chain");
      }

      if (deps["prisma"] || deps["@prisma/client"]) detectedDbOrms.push(`Prisma ORM ${deps["@prisma/client"] || ""}`);
      if (deps["typeorm"]) detectedDbOrms.push(`TypeORM ${deps["typeorm"]}`);
      if (deps["sequelize"]) detectedDbOrms.push(`Sequelize ${deps["sequelize"]}`);
      if (deps["mongoose"]) detectedDbOrms.push(`Mongoose ${deps["mongoose"]}`);
      if (deps["pg"] && !detectedDbOrms.includes("PostgreSQL")) detectedDbOrms.push("PostgreSQL");
      if (deps["mysql2"] && !detectedDbOrms.includes("MySQL")) detectedDbOrms.push("MySQL");
      if (deps["mongodb"] && !detectedDbOrms.includes("MongoDB")) detectedDbOrms.push("MongoDB");

      if (deps["jsonwebtoken"] && !detectedAuthSecurity.includes("JWT")) detectedAuthSecurity.push("JWT Auth");
      if (deps["passport"] && !detectedAuthSecurity.includes("Passport.js")) detectedAuthSecurity.push("Passport.js");
      if (deps["helmet"] && !detectedAuthSecurity.includes("Helmet")) detectedAuthSecurity.push("Helmet");
      if (deps["cors"] && !detectedAuthSecurity.includes("CORS")) detectedAuthSecurity.push("CORS");
    } catch (e) {}
  }

  // Parse requirements.txt / pyproject.toml / Pipfile (Python)
  const reqsFile = input.files.find(f => f.filename.endsWith("requirements.txt") || f.filename.endsWith("pyproject.toml") || f.filename.endsWith("Pipfile"));
  if (reqsFile) {
    const lines = reqsFile.content.split("\n");
    for (const line of lines) {
      const cleanLine = line.trim().toLowerCase();
      if (cleanLine.includes("django")) {
        detectedFramework = "Django";
        detectedPatterns.push("MVC (MVT)", "ActiveRecord");
      } else if (cleanLine.includes("fastapi")) {
        detectedFramework = "FastAPI";
        detectedPatterns.push("Dependency Injection", "Asynchronous endpoints");
      } else if (cleanLine.includes("flask")) {
        detectedFramework = "Flask";
        detectedPatterns.push("Microframework", "WSGI Application");
      }

      if (cleanLine.includes("sqlalchemy") && !detectedDbOrms.includes("SQLAlchemy")) detectedDbOrms.push("SQLAlchemy ORM");
      if (cleanLine.includes("tortoise-orm") && !detectedDbOrms.includes("Tortoise ORM")) detectedDbOrms.push("Tortoise ORM");
      if (cleanLine.includes("peewee") && !detectedDbOrms.includes("Peewee")) detectedDbOrms.push("Peewee ORM");
      if (cleanLine.includes("pymongo") && !detectedDbOrms.includes("MongoDB")) detectedDbOrms.push("MongoDB");
      if (cleanLine.includes("psycopg2") && !detectedDbOrms.includes("PostgreSQL")) detectedDbOrms.push("PostgreSQL");

      if ((cleanLine.includes("jwt") || cleanLine.includes("jsonwebtoken")) && !detectedAuthSecurity.includes("JWT")) detectedAuthSecurity.push("JWT Auth");
      if ((cleanLine.includes("passlib") || cleanLine.includes("bcrypt")) && !detectedAuthSecurity.includes("Password Hashing")) detectedAuthSecurity.push("Password Hashing");
      if (cleanLine.includes("oauth") && !detectedAuthSecurity.includes("OAuth2")) detectedAuthSecurity.push("OAuth2 Support");
    }
  }

  // Parse pom.xml / build.gradle (Java/Kotlin)
  const pomFile = input.files.find(f => f.filename.endsWith("pom.xml") || f.filename.endsWith("build.gradle"));
  if (pomFile) {
    const content = pomFile.content;
    if (content.includes("spring-boot")) {
      detectedFramework = "Spring Boot";
      detectedPatterns.push("IoC / Dependency Injection", "Spring Bean Lifecycle");
    }
    if ((content.includes("spring-boot-starter-data-jpa") || content.includes("hibernate")) && !detectedDbOrms.includes("Spring Data JPA / Hibernate")) {
      detectedDbOrms.push("Spring Data JPA / Hibernate");
    }
    if (content.includes("spring-boot-starter-security") && !detectedAuthSecurity.includes("Spring Security")) {
      detectedAuthSecurity.push("Spring Security Filter Chain");
    }
    if (content.includes("h2") && !detectedDbOrms.includes("H2 Database")) detectedDbOrms.push("H2 In-Memory DB");
    if (content.includes("postgresql") && !detectedDbOrms.includes("PostgreSQL")) detectedDbOrms.push("PostgreSQL");
    if (content.includes("mysql") && !detectedDbOrms.includes("MySQL")) detectedDbOrms.push("MySQL");
    if ((content.includes("jjwt") || content.includes("jwt")) && !detectedAuthSecurity.includes("JWT")) detectedAuthSecurity.push("JWT Authentication");
  }

  // Parse composer.json (PHP Laravel)
  const composerFile = input.files.find(f => f.filename.endsWith("composer.json"));
  if (composerFile) {
    try {
      const comp = JSON.parse(composerFile.content);
      const reqs = comp.require || {};
      if (reqs["laravel/framework"]) {
        detectedFramework = `Laravel ${reqs["laravel/framework"]}`;
        detectedPatterns.push("MVC", "Facade Pattern", "Eloquent Active Record");
        detectedDbOrms.push("Eloquent ORM");
      }
      if (reqs["laravel/sanctum"] && !detectedAuthSecurity.includes("Sanctum")) detectedAuthSecurity.push("Sanctum Token Auth");
      if (reqs["laravel/passport"] && !detectedAuthSecurity.includes("Passport")) detectedAuthSecurity.push("Passport OAuth2");
    } catch (e) {}
  }

  // Parse Gemfile (Ruby Rails)
  const gemfile = input.files.find(f => f.filename.endsWith("Gemfile"));
  if (gemfile) {
    const content = gemfile.content;
    if (content.includes("gem 'rails'") || content.includes('gem "rails"')) {
      detectedFramework = "Ruby on Rails";
      detectedPatterns.push("MVC", "Convention Over Configuration", "Active Record");
      detectedDbOrms.push("ActiveRecord ORM");
    }
    if ((content.includes("gem 'devise'") || content.includes('gem "devise"')) && !detectedAuthSecurity.includes("Devise")) {
      detectedAuthSecurity.push("Devise Session Auth");
    }
    if ((content.includes("gem 'jwt'") || content.includes('gem "jwt"')) && !detectedAuthSecurity.includes("JWT")) {
      detectedAuthSecurity.push("JWT");
    }
  }

  if (!detectedFramework) {
    if (format === "laravel") detectedFramework = "Laravel";
    else if (format === "express") detectedFramework = "Express.js";
    else if (format === "django") detectedFramework = "Django";
    else if (format === "springboot") detectedFramework = "Spring Boot";
    else if (format === "nestjs") detectedFramework = "NestJS";
    else if (format === "rails") detectedFramework = "Ruby on Rails";
    else detectedFramework = format;
  }

  // Build composite sublabel
  const patternStr = patterns.length > 0 ? patterns.slice(0, 2).join(" + ") : "Standard";
  const ormStr = orm ? ` | ${orm}` : "";
  const authStr = authStrategy ? ` | ${authStrategy}` : "";

  // 1. Generate Boot Lifecycle Sequence Nodes & Edges
  if (format === "laravel") {
    nodes.push(
      { id: "entry", label: "public/index.php", sublabel: `Laravel Boot Loader | ${patternStr}${ormStr}`, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "public/index.php:1" },
      { id: "bootstrap", label: "bootstrap/app.php", sublabel: `Service Container Setup${authStr}`, category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "bootstrap/app.php:1" },
      { id: "kernel", label: "app/Http/Kernel.php", sublabel: `HTTP Middleware Pipeline (${middlewares.length} layers)`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "app/Http/Kernel.php:1" },
      { id: "routing", label: "RouteServiceProvider", sublabel: "Controller Action Routing", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "app/Providers/RouteServiceProvider.php:1" },
      { id: "response", label: "HTTP Response", sublabel: "Send Output back to client", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "public/index.php:50" }
    );
  } else if (format === "express") {
    nodes.push(
      { id: "entry", label: "server.js", sublabel: `Express.js Entry | ${patternStr}${ormStr}`, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:1" },
      { id: "bootstrap", label: "express() init", sublabel: `App Context | ${middlewares.slice(0, 3).join(", ") || "Basic"}${authStr}`, category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:5" },
      { id: "kernel", label: "Middleware Stack", sublabel: `${middlewares.length} middleware layers registered`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:10" },
      { id: "routing", label: "Route Controllers", sublabel: `${validator ? validator + " validation | " : ""}Router handlers`, category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:20" },
      { id: "response", label: "res.json() output", sublabel: "HTTP response serialization", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "server.js:25" }
    );
  } else if (format === "django") {
    nodes.push(
      { id: "entry", label: "wsgi.py", sublabel: `Django WSGI | ${patternStr}${ormStr}`, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "wsgi.py:1" },
      { id: "bootstrap", label: "settings.py", sublabel: `Configuration & DB${authStr}`, category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "settings.py:1" },
      { id: "kernel", label: "MIDDLEWARE hooks", sublabel: `Security & session middleware (${middlewares.length} layers)`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "settings.py:40" },
      { id: "routing", label: "urls.py", sublabel: "Root URL Resolver mapping", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "urls.py:1" },
      { id: "response", label: "views.py execution", sublabel: `${validator ? validator + " | " : ""}HTTP Template view response`, category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "views.py:1" }
    );
  } else if (format === "springboot") {
    nodes.push(
      { id: "entry", label: "Main Application", sublabel: `@SpringBootApplication | ${patternStr}${ormStr}`, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "Application.java:1" },
      { id: "bootstrap", label: "Spring Context", sublabel: `IoC Container${authStr}`, category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "Application.java:10" },
      { id: "kernel", label: "SecurityFilterChain", sublabel: `Servlet Filters & Security (${middlewares.length} layers)`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "SecurityConfig.java:1" },
      { id: "routing", label: "DispatcherServlet", sublabel: `${validator ? validator + " | " : ""}Handler mappings`, category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "Application.java:15" },
      { id: "response", label: "@RestController", sublabel: "Controller endpoint response", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "Controller.java:1" }
    );
  } else if (format === "nestjs") {
    nodes.push(
      { id: "entry", label: "main.ts", sublabel: `NestFactory | ${patternStr}${ormStr}`, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "main.ts:1" },
      { id: "bootstrap", label: "app.module.ts", sublabel: `DI Module Compilation${authStr}`, category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "app.module.ts:1" },
      { id: "kernel", label: "Guards & Interceptors", sublabel: `Lifecycle pipeline (${middlewares.length} layers)`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "main.ts:10" },
      { id: "routing", label: "@Controller() router", sublabel: `${validator ? validator + " | " : ""}Controller Action mapping`, category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "app.controller.ts:1" },
      { id: "response", label: "Observable/JSON", sublabel: "HTTP response serialization", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "app.controller.ts:15" }
    );
  } else if (format === "rails") {
    nodes.push(
      { id: "entry", label: "config.ru", sublabel: `Rack Server | ${patternStr}${ormStr}`, category: "ingress", suggestedX: 0, suggestedY: 0, sourceRef: "config.ru:1" },
      { id: "bootstrap", label: "config/boot.rb", sublabel: `Rails Config & Environment${authStr}`, category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "config/boot.rb:1" },
      { id: "kernel", label: "Rack Middleware", sublabel: `Session, Cookies & Static (${middlewares.length} layers)`, category: "compute", suggestedX: 0, suggestedY: 0, sourceRef: "config/application.rb:1" },
      { id: "routing", label: "config/routes.rb", sublabel: "ActionDispatch Router resolution", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "config/routes.rb:1" },
      { id: "response", label: "ActionController", sublabel: "ActionView response rendering", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "app/controllers/application_controller.rb:1" }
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

  // ORM node
  if (orm) {
    nodes.push({ id: "orm-layer", label: orm, sublabel: "Data Access Layer", category: "database", suggestedX: 0, suggestedY: 0, sourceRef: "models:1" });
    edges.push({ from: "routing", to: "orm-layer", label: "queries" });
  }

  // Auth node
  if (authStrategy) {
    nodes.push({ id: "auth-layer", label: authStrategy, sublabel: "Authentication Strategy", category: "security", suggestedX: 0, suggestedY: 0, sourceRef: "auth:1" });
    edges.push({ from: "kernel", to: "auth-layer", label: "validates" });
  }

  // ── Scan for Actual Routes ──
  const detectedRoutes: { method: string; path: string; file: string; line: number }[] = [];

  for (const file of input.files) {
    const content = file.content;
    const lines = content.split("\n");

    lines.forEach((line, index) => {
      const lineNum = index + 1;

      // Express routes: app.get('/path', ...) or router.post('/path', ...)
      const expressRouteMatch = line.match(/(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/);
      if (expressRouteMatch) {
        detectedRoutes.push({ method: expressRouteMatch[1].toUpperCase(), path: expressRouteMatch[2], file: file.filename, line: lineNum });
      }

      // NestJS decorators: @Get('/path'), @Post('/path')
      const nestRouteMatch = line.match(/@(Get|Post|Put|Patch|Delete)\s*\(\s*['"`]([^'"`]*)['"`]\s*\)/);
      if (nestRouteMatch) {
        detectedRoutes.push({ method: nestRouteMatch[1].toUpperCase(), path: nestRouteMatch[2] || "/", file: file.filename, line: lineNum });
      }

      // Django: path('url/', view)
      const djangoRouteMatch = line.match(/path\s*\(\s*['"`]([^'"`]+)['"`]/);
      if (djangoRouteMatch && format === "django") {
        detectedRoutes.push({ method: "ALL", path: djangoRouteMatch[1], file: file.filename, line: lineNum });
      }

      // Spring: @GetMapping("/path"), @PostMapping("/path")
      const springRouteMatch = line.match(/@(Get|Post|Put|Delete|Patch|Request)Mapping\s*\(\s*(?:value\s*=\s*)?['"`]([^'"`]*)['"`]/);
      if (springRouteMatch) {
        detectedRoutes.push({ method: springRouteMatch[1].toUpperCase().replace("REQUEST", "ALL"), path: springRouteMatch[2], file: file.filename, line: lineNum });
      }

      // Laravel: Route::get('/path', ...)
      const laravelRouteMatch = line.match(/Route::(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/);
      if (laravelRouteMatch) {
        detectedRoutes.push({ method: laravelRouteMatch[1].toUpperCase(), path: laravelRouteMatch[2], file: file.filename, line: lineNum });
      }

      // Rails: get '/path', to: 'controller#action'
      const railsRouteMatch = line.match(/(get|post|put|patch|delete)\s+['"`]([^'"`]+)['"`]/);
      if (railsRouteMatch && format === "rails") {
        detectedRoutes.push({ method: railsRouteMatch[1].toUpperCase(), path: railsRouteMatch[2], file: file.filename, line: lineNum });
      }
    });
  }

  // Add detected routes as nodes (up to 8)
  detectedRoutes.slice(0, 8).forEach((route, i) => {
    const routeId = `route-${i}`;
    nodes.push({
      id: routeId,
      label: `${route.method} ${route.path}`,
      sublabel: `Endpoint handler`,
      category: "ingress",
      suggestedX: 0,
      suggestedY: 0,
      sourceRef: `${route.file}:${route.line}`
    });
    edges.push({ from: "routing", to: routeId, label: "dispatches" });
  });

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
          if (/APP_DEBUG\s*=\s*true/i.test(line)) {
            warnings.push({ ruleId: "RF-LAR-001", severity: "critical", title: "Laravel debug mode enabled in production", detail: "Laravel APP_DEBUG is set to true. Debug mode displays detailed error pages with stack traces containing secrets.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["bootstrap"], fixDiff: { before: line, after: "APP_DEBUG=false", language: "ini" } });
          }
          if (/APP_KEY\s*=\s*['"]?\s*['"]?$/i.test(line)) {
            warnings.push({ ruleId: "RF-LAR-002", severity: "high", title: "Laravel application key missing", detail: "APP_KEY env variable is empty. Secure cryptographic operations require a 32-character key generated via php artisan key:generate.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["bootstrap"] });
          }
        });
      }

      if (format === "express") {
        if (content.includes("helmet")) hasHelmet = true;
        if (content.includes("csurf") || content.includes("express-csrf") || content.includes("csrf")) hasCsurf = true;

        lines.forEach((line, index) => {
          const lineNum = index + 1;
          if (line.includes("app.listen(") && !content.includes("helmet")) {
            warnings.push({ ruleId: "RF-EXP-002", severity: "medium", title: "Helmet middleware missing in Express", detail: "Express application starts without Helmet middleware. Helmet sets critical security-related HTTP response headers (X-Frame-Options, CSP, HSTS).", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["kernel"] });
          }
          if (line.includes("app.listen(") && !hasCsurf) {
            warnings.push({ ruleId: "RF-EXP-001", severity: "high", title: "CSRF protection missing in Express.js", detail: "Express application does not register CSRF token validation middleware. Vulnerable to cross-site request forgery attacks.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["kernel"] });
          }
          // SQL injection via string concatenation
          if (/query\s*\(\s*['"`].*\$\{/.test(line) || /query\s*\(\s*['"`].*\+/.test(line)) {
            warnings.push({ ruleId: "RF-EXP-003", severity: "critical", title: "Potential SQL injection via string concatenation", detail: "Database query uses string interpolation or concatenation instead of parameterized queries. This is vulnerable to SQL injection attacks.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["routing"] });
          }
        });
      }

      if (format === "django") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          if (/DEBUG\s*=\s*True/i.test(line)) {
            warnings.push({ ruleId: "RF-DJG-001", severity: "critical", title: "Django debug mode enabled in production", detail: "Django settings define DEBUG = True. This exposes local server files, execution structures, and stack traces.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["bootstrap"], fixDiff: { before: line, after: "DEBUG = False", language: "python" } });
          }
          if (/ALLOWED_HOSTS\s*=\s*\[\s*['"]?\*['"]?\s*\]/i.test(line)) {
            warnings.push({ ruleId: "RF-DJG-002", severity: "high", title: "Django ALLOWED_HOSTS contains wildcard", detail: "ALLOWED_HOSTS is set to ['*']. This permits requests from any domain, making the application vulnerable to HTTP Host Header attacks.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["bootstrap"] });
          }
          // Django raw SQL
          if (line.includes("raw(") && (line.includes("%s") || line.includes("format"))) {
            warnings.push({ ruleId: "RF-DJG-003", severity: "high", title: "Django raw SQL with string formatting", detail: "Using .raw() with string formatting instead of parameterized queries creates SQL injection risk.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["routing"] });
          }
        });
      }

      if (format === "springboot") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          if (line.includes("anyRequest().permitAll()")) {
            warnings.push({ ruleId: "RF-SPR-001", severity: "high", title: "Insecure Spring Security filter chain", detail: "Spring Security filter chain allows all requests via permitAll(). Add authorization rules like authenticated() or hasRole().", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["kernel"] });
          }
          if (/h2\.console\.enabled\s*=\s*true/i.test(line)) {
            warnings.push({ ruleId: "RF-SPR-002", severity: "medium", title: "H2 Database Console enabled", detail: "In-memory H2 database console is enabled. Disable in production to prevent unauthorized database query execution.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["bootstrap"], fixDiff: { before: line, after: "spring.h2.console.enabled=false", language: "properties" } });
          }
        });
      }

      if (format === "nestjs") {
        if (content.includes("ValidationPipe")) hasValidationPipe = true;
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          if (line.includes("enableCors(") && (line.includes("origin: '*'") || line.includes("cors: true"))) {
            warnings.push({ ruleId: "RF-NST-001", severity: "medium", title: "NestJS CORS with unrestricted origins", detail: "CORS is set to wildcard '*' or enabled globally without restrictions. Restrict CORS access to explicitly allowed domains.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["kernel"] });
          }
          if (line.includes("NestFactory.create") && !hasValidationPipe) {
            warnings.push({ ruleId: "RF-NST-002", severity: "high", title: "NestJS Global Validation Pipe not registered", detail: "NestJS application bootstraps without useGlobalPipes(new ValidationPipe()). DTO validations will not run, allowing malformed input.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["kernel"] });
          }
        });
      }

      if (format === "rails") {
        lines.forEach((line, index) => {
          const lineNum = index + 1;
          if (/secret_key_base\s*=\s*['"][a-f0-9]{32,}['"]/i.test(line)) {
            warnings.push({ ruleId: "RF-RLS-001", severity: "critical", title: "Hardcoded secret_key_base in Rails", detail: "secret_key_base is hardcoded. Session cookies could be forged if this key is leaked. Use Rails credentials or environment variables.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["bootstrap"] });
          }
          if (line.includes("config.hosts.clear") || line.includes("config.hosts = nil")) {
            warnings.push({ ruleId: "RF-RLS-002", severity: "high", title: "Rails Host Authorization disabled", detail: "Host authorization filters are cleared. Application is vulnerable to DNS Rebinding and HTTP Host Header attacks.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["kernel"] });
          }
        });
      }

      // ── Cross-framework: hardcoded secrets ──
      lines.forEach((line, index) => {
        const lineNum = index + 1;
        if (/(?:password|secret|api_key|apikey|token)\s*[:=]\s*['"][^'"]{8,}['"]/i.test(line) && !line.includes("process.env") && !line.includes("os.environ") && !line.includes("ENV[") && !line.trimStart().startsWith("//") && !line.trimStart().startsWith("#")) {
          warnings.push({ ruleId: "RF-SEC-001", severity: "critical", title: "Hardcoded credential in source code", detail: "A password, secret, API key, or token appears to be hardcoded. Use environment variables or a secrets manager (Vault, AWS Secrets Manager).", sourceRef: `${file.filename}:${lineNum}`, nodeIds: nodes.length > 0 ? [nodes[0].id] : [] });
        }
      });

    } catch (err: any) {
      parseErrors.push(`Failed to parse file ${file.filename}: ${err.message}`);
    }
  }

  // ── Optimization Suggestions ──
  if (input.options.includeOptimizations && nodes.length > 0) {
    suggestions.push({
      icon: "⚡",
      title: "Optimize Middleware Stack",
      detail: `${middlewares.length} middleware layers detected. Review ordering — place authentication/authorization early, and logging/compression middleware at optimal positions to reduce latency.`,
      category: "performance"
    });

    if (detectedRoutes.length > 5) {
      suggestions.push({
        icon: "📊",
        title: "API versioning recommended",
        detail: `${detectedRoutes.length} endpoints detected. Consider API versioning (e.g., /v1/, /v2/) to manage breaking changes safely.`,
        category: "reliability"
      });
    }

    if (!validator) {
      suggestions.push({
        icon: "🛡️",
        title: "Add input validation layer",
        detail: `No validation library detected. Add ${format === "nestjs" ? "class-validator with ValidationPipe" : format === "express" ? "Joi or Zod" : "framework-specific validation"} to prevent malformed input from reaching business logic.`,
        category: "security"
      });
    }

    if (orm) {
      suggestions.push({
        icon: "💾",
        title: `${orm} detected — add query optimization`,
        detail: `Consider adding database connection pooling, query caching, and N+1 query detection (e.g., ${orm === "Prisma" ? "Prisma query events" : orm === "Sequelize" ? "sequelize-query-logging" : "query monitoring"}).`,
        category: "performance"
      });
    }

    nodes.forEach(n => {
      n.framework = detectedFramework || undefined;
      n.designPatterns = detectedPatterns.length > 0 ? Array.from(new Set(detectedPatterns)) : undefined;
      n.dbOrms = detectedDbOrms.length > 0 ? Array.from(new Set(detectedDbOrms)) : undefined;
      n.authSecurity = detectedAuthSecurity.length > 0 ? Array.from(new Set(detectedAuthSecurity)) : undefined;
      n.description = `Backend request flow component representing '${n.label}' inside the application architecture.`;
    });
  }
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
      confidence: provider ? 0.95 : 0.85,
      parseErrors,
      truncated: false,
      durationMs
    }
  };
}
