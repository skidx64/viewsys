import { AgentWarning, Severity } from "@viewsys/shared";

export interface DockerComposeService {
  name: string;
  image?: string;
  build?: any;
  ports?: (string | number | any)[];
  environment?: Record<string, any> | string[];
  privileged?: boolean;
  user?: string;
  deploy?: {
    resources?: {
      limits?: {
        cpus?: string;
        memory?: string;
      };
    };
  };
  mem_limit?: string;
  cpus?: number;
}

export interface DockerComposeIR {
  file: string;
  line: number;
  services: Record<string, DockerComposeService>;
}

interface RuleDefinition {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
}

const RULES: Record<string, RuleDefinition> = {
  "DKR-001": {
    ruleId: "DKR-001",
    severity: "critical",
    title: "Exposed plaintext credentials",
    detail: "Plaintext password, key, or token detected in environment variables. Credentials should be injected via env references or secret files.",
    fix: "Use environment references (e.g. DB_PASS=${DB_PASSWORD}) or docker secrets instead of static text values.",
  },
  "DKR-002": {
    ruleId: "DKR-002",
    severity: "critical",
    title: "Database port publicly exposed",
    detail: "A database service (e.g., PostgreSQL, MySQL, Redis) publishes its port directly to the host network interface without restricting accessibility.",
    fix: "Restrict database port exposure to localhost (127.0.0.1:5432:5432) or utilize internal docker network bridging instead.",
  },
  "DKR-003": {
    ruleId: "DKR-003",
    severity: "critical",
    title: "Privileged mode enabled",
    detail: "Container has privileged: true enabled, granting it full root capability access to the underlying host kernel.",
    fix: "Remove privileged: true and instead add specific required capabilities using cap_add.",
  },
  "DKR-004": {
    ruleId: "DKR-004",
    severity: "high",
    title: "Root execution enabled",
    detail: "The container executes processes as root user by default. Bypassing user namespace configs poses host filesystem threats.",
    fix: "Specify a non-root user account (e.g. user: '1000:1000') inside the service definition.",
  },
  "DKR-005": {
    ruleId: "DKR-005",
    severity: "medium",
    title: "Resource constraints missing",
    detail: "The service container has no memory or CPU limits specified, allowing a single service to monopolize host resource allocations.",
    fix: "Add mem_limit, cpus properties, or configure deploy.resources.limits constraints.",
  },
  "DKR-006": {
    ruleId: "DKR-006",
    severity: "medium",
    title: "Insecure plaintext communication ports",
    detail: "Container publishes unencrypted HTTP/FTP/Telnet communication ports (e.g., port 80, 8080) directly to the outside interface.",
    fix: "Employ an SSL-enabled reverse proxy container (e.g. Nginx, Traefik) and route traffic internally.",
  },
};

export function checkDockerRules(ir: DockerComposeIR): AgentWarning[] {
  const warnings: AgentWarning[] = [];
  const sourceRef = `${ir.file}:${ir.line}`;

  const dbImages = ["postgres", "mysql", "mariadb", "redis", "mongo", "elasticsearch", "mssql"];

  for (const [serviceName, service] of Object.entries(ir.services)) {
    const localId = `docker-svc-${serviceName}`;

    // Helper to check for database images or service names
    const isDb = dbImages.some(
      (db) =>
        (service.image && service.image.toLowerCase().includes(db)) ||
        serviceName.toLowerCase().includes(db)
    );

    // Parse ports list
    const ports = service.ports || [];

    // --- DKR-001: Plaintext Secrets in Environment ---
    if (service.environment) {
      const checkEnvVal = (key: string, val: any) => {
        const uppercaseKey = key.toUpperCase();
        const sensitiveKeys = ["PASS", "SECRET", "TOKEN", "KEY", "CRED", "AUTH"];
        const isSensitiveKey = sensitiveKeys.some((s) => uppercaseKey.includes(s));
        if (isSensitiveKey && val) {
          const strVal = String(val);
          // If it doesn't start with $ or have ${}, it is probably a plaintext literal
          if (!strVal.startsWith("$") && !strVal.includes("${")) {
            warnings.push(createWarning("DKR-001", sourceRef, [localId]));
          }
        }
      };

      if (Array.isArray(service.environment)) {
        for (const envItem of service.environment) {
          const splitIdx = envItem.indexOf("=");
          if (splitIdx !== -1) {
            const key = envItem.substring(0, splitIdx);
            const val = envItem.substring(splitIdx + 1);
            checkEnvVal(key, val);
          }
        }
      } else {
        for (const [key, val] of Object.entries(service.environment)) {
          checkEnvVal(key, val);
        }
      }
    }

    // --- DKR-002: DB Exposed / DKR-006: Insecure ports ---
    for (const portItem of ports) {
      let hostPort: number | null = null;
      let hostIp: string = "0.0.0.0"; // default if unspecified

      const portStr = String(portItem);
      // Syntax: [ip:]hostPort:containerPort or hostPort:containerPort or just containerPort
      const parts = portStr.split(":");
      if (parts.length === 3) {
        hostIp = parts[0];
        hostPort = parseInt(parts[1], 10);
      } else if (parts.length === 2) {
        hostPort = parseInt(parts[0], 10);
      }

      if (hostPort !== null && !isNaN(hostPort)) {
        const isWildcard = hostIp === "0.0.0.0" || hostIp === "" || hostIp === "::";

        // DB exposed check
        if (isDb && isWildcard) {
          warnings.push(createWarning("DKR-002", sourceRef, [localId]));
        }

        // Insecure plaintext ports check
        const insecurePorts = [80, 8080, 3000, 23, 21];
        if (insecurePorts.includes(hostPort) && isWildcard && !isDb) {
          warnings.push(createWarning("DKR-006", sourceRef, [localId]));
        }
      }
    }

    // --- DKR-003: Privileged mode ---
    if (service.privileged === true) {
      warnings.push(createWarning("DKR-003", sourceRef, [localId]));
    }

    // --- DKR-004: User execution ---
    if (!service.user || service.user === "0" || service.user === "0:0" || service.user === "root") {
      warnings.push(createWarning("DKR-004", sourceRef, [localId]));
    }

    // --- DKR-005: Resource limits ---
    const limits = service.deploy?.resources?.limits;
    const hasLimits = limits?.cpus || limits?.memory || service.mem_limit || service.cpus;
    if (!hasLimits) {
      warnings.push(createWarning("DKR-005", sourceRef, [localId]));
    }
  }

  return warnings;
}

function createWarning(ruleId: string, sourceRef: string, nodeIds: string[]): AgentWarning {
  const rule = RULES[ruleId];
  return {
    ruleId,
    severity: rule.severity,
    title: rule.title,
    detail: rule.detail,
    fix: rule.fix,
    sourceRef,
    nodeIds,
  };
}
