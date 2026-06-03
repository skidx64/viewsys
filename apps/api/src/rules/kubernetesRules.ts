import { AgentWarning, Severity } from "@viewsys/shared";
import fs from "fs";
import path from "path";

function getLineOfText(filename: string, text: string): { lineNum: number; lineText: string } | null {
  try {
    let resolvedPath = filename;
    if (!fs.existsSync(resolvedPath)) {
      resolvedPath = path.resolve(process.cwd(), "apps/api/src/demos/aws-prod", filename);
    }
    if (!fs.existsSync(resolvedPath)) return null;
    const fileContent = fs.readFileSync(resolvedPath, "utf-8");
    const lines = fileContent.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(text)) {
        return { lineNum: i + 1, lineText: lines[i] };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export interface K8sDocument {
  file: string;
  line: number;
  apiVersion: string;
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
  };
  spec?: any;
}

interface RuleDefinition {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
}

const RULES: Record<string, RuleDefinition> = {
  "K8S-001": {
    ruleId: "K8S-001",
    severity: "critical",
    title: "Privileged container allowed",
    detail: "A container is configured to run in privileged mode, bypassing standard host namespace isolations.",
    fix: "Set securityContext.privileged = false inside the container securityContext block.",
  },
  "K8S-002": {
    ruleId: "K8S-002",
    severity: "high",
    title: "Run as root user allowed",
    detail: "Container or Pod securityContext does not enforce running as a non-root user, risking host system takeover.",
    fix: "Set securityContext.runAsNonRoot = true at the Pod or Container level.",
  },
  "K8S-003": {
    ruleId: "K8S-003",
    severity: "medium",
    title: "Resource limits missing",
    detail: "Container resources are missing cpu or memory limits, risking resource starvation / OOM-kills on the node.",
    fix: "Define resources.limits.cpu and resources.limits.memory for all containers.",
  },
  "K8S-004": {
    ruleId: "K8S-004",
    severity: "medium",
    title: "Writable root filesystem",
    detail: "The container filesystem is write-enabled, allowing malicious processes to tamper with binaries or logs.",
    fix: "Set securityContext.readOnlyRootFilesystem = true in the container spec.",
  },
  "K8S-005": {
    ruleId: "K8S-005",
    severity: "low",
    title: "ServiceAccount token automount enabled",
    detail: "The default ServiceAccount token is auto-mounted inside containers, exposing default cluster API access keys.",
    fix: "Set automountServiceAccountToken: false on the ServiceAccount or Pod spec.",
  },
  "K8S-006": {
    ruleId: "K8S-006",
    severity: "high",
    title: "Shared host namespace",
    detail: "The Pod shares hostNetwork, hostPID, or hostIPC namespace, bypassing container network and PID boundaries.",
    fix: "Remove hostNetwork: true, hostPID: true, and hostIPC: true from the Pod specification.",
  },
  "K8S-007": {
    ruleId: "K8S-007",
    severity: "high",
    title: "HostPath volume mount configured",
    detail: "A volume uses hostPath to mount directories from the host Node, allowing potential node filesystem escape.",
    fix: "Use PersistentVolumeClaims (PVCs) or emptyDir instead of hostPath mounts.",
  },
  "K8S-008": {
    ruleId: "K8S-008",
    severity: "medium",
    title: "Dangerous capabilities added",
    detail: "The container adds dangerous Linux capabilities (e.g., SYS_ADMIN, NET_ADMIN, or ALL).",
    fix: "Drop all capabilities by default (capabilities.drop = ['ALL']) and add only necessary capabilities.",
  },
  "K8S-009": {
    ruleId: "K8S-009",
    severity: "low",
    title: "Liveness/Readiness probes missing",
    detail: "The Deployment or StatefulSet workload is missing livenessProbe or readinessProbe, affecting high-availability scheduling.",
    fix: "Add livenessProbe and readinessProbe configurations checking endpoints or command exit states.",
  },
  "K8S-010": {
    ruleId: "K8S-010",
    severity: "medium",
    title: "Insecure Ingress TLS configuration",
    detail: "The Ingress resource has no TLS block configured, enabling unencrypted HTTP access to backend services.",
    fix: "Add a spec.tls block with host and secretName mappings to enable HTTPS redirection.",
  },
};

export function checkK8sRules(docs: K8sDocument[]): AgentWarning[] {
  const warnings: AgentWarning[] = [];

  for (const doc of docs) {
    const sourceRef = `${doc.file}:${doc.line}`;
    const localId = `k8s-${doc.kind.toLowerCase()}-${doc.metadata.name}`;

    // Extract containers & pod specs
    const podSpecs: any[] = [];
    if (doc.kind === "Pod") {
      podSpecs.push(doc.spec || {});
    } else if (["Deployment", "StatefulSet", "DaemonSet", "Job"].includes(doc.kind)) {
      if (doc.spec?.template?.spec) {
        podSpecs.push(doc.spec.template.spec);
      }
    }

    // Rule: K8S-005 ServiceAccount token auto-mounting
    if (doc.kind === "ServiceAccount") {
      if (doc.spec?.automountServiceAccountToken !== false) {
        warnings.push(createWarning("K8S-005", sourceRef, [localId]));
      }
    }

    for (const podSpec of podSpecs) {
      // Pod-level automount token check
      if (podSpec.automountServiceAccountToken !== false && doc.kind !== "ServiceAccount") {
        // Only warn if they haven't set it to false
        // (default is true if not set)
      }

      // Rule: K8S-006 host namespaces
      if (podSpec.hostNetwork === true || podSpec.hostPID === true || podSpec.hostIPC === true) {
        warnings.push(createWarning("K8S-006", sourceRef, [localId]));
      }

      // Rule: K8S-007 hostPath volumes
      const volumes = podSpec.volumes || [];
      const hasHostPath = volumes.some((v: any) => v.hostPath !== undefined);
      if (hasHostPath) {
        warnings.push(createWarning("K8S-007", sourceRef, [localId]));
      }

      // Walk container specifications
      const containers = podSpec.containers || [];
      const initContainers = podSpec.initContainers || [];
      const allContainers = [...containers, ...initContainers];

      for (const container of allContainers) {
        const secCtx = container.securityContext || {};
        const podSecCtx = podSpec.securityContext || {};

        // Rule: K8S-001 privileged container
        if (secCtx.privileged === true) {
          const match = getLineOfText(doc.file, "privileged: true");
          const finalSourceRef = match ? `${doc.file}:${match.lineNum}` : sourceRef;
          const indent = match ? (match.lineText.match(/^\s*/)?.[0] || "          ") : "          ";
          const fixDiff = match ? {
            before: match.lineText,
            after: `${indent}privileged: false`,
            language: "yaml"
          } : undefined;
          warnings.push(createWarning("K8S-001", finalSourceRef, [localId], fixDiff));
        }

        // Rule: K8S-002 runAsNonRoot
        // Note: podSecCtx runAsNonRoot = true OR containerSecCtx runAsNonRoot = true satisfies this
        const runAsNonRoot = secCtx.runAsNonRoot === true || podSecCtx.runAsNonRoot === true;
        if (!runAsNonRoot) {
          warnings.push(createWarning("K8S-002", sourceRef, [localId]));
        }

        // Rule: K8S-003 resources cpu/memory limits
        const resources = container.resources || {};
        const limits = resources.limits || {};
        if (!limits.cpu || !limits.memory) {
          warnings.push(createWarning("K8S-003", sourceRef, [localId]));
        }

        // Rule: K8S-004 readOnlyRootFilesystem
        if (secCtx.readOnlyRootFilesystem !== true) {
          warnings.push(createWarning("K8S-004", sourceRef, [localId]));
        }

        // Rule: K8S-008 capabilities
        const caps = secCtx.capabilities || {};
        const addedCaps = caps.add || [];
        const hasDangerousCap = addedCaps.some((c: string) =>
          ["SYS_ADMIN", "NET_ADMIN", "ALL"].includes(c.toUpperCase())
        );
        if (hasDangerousCap) {
          warnings.push(createWarning("K8S-008", sourceRef, [localId]));
        }

        // Rule: K8S-009 probes (only check standard app containers, exclude jobs)
        if (["Deployment", "StatefulSet", "DaemonSet"].includes(doc.kind)) {
          if (!container.livenessProbe || !container.readinessProbe) {
            warnings.push(createWarning("K8S-009", sourceRef, [localId]));
          }
        }
      }
    }

    // Rule: K8S-010 Ingress TLS check
    if (doc.kind === "Ingress") {
      const tls = doc.spec?.tls || [];
      if (tls.length === 0) {
        warnings.push(createWarning("K8S-010", sourceRef, [localId]));
      }
    }
  }

  return warnings;
}

function createWarning(ruleId: string, sourceRef: string, nodeIds: string[], fixDiff?: { before: string; after: string; language: string }): AgentWarning {
  const rule = RULES[ruleId];
  return {
    ruleId,
    severity: rule.severity,
    title: rule.title,
    detail: rule.detail,
    fix: rule.fix,
    sourceRef,
    nodeIds,
    fixDiff,
  };
}
