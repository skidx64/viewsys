import { TerraformIR, TerraformResource } from "../parser/hcl";
import { AgentWarning, Severity } from "@viewsys/shared";
import fs from "fs";
import path from "path";

function getOriginalLine(filename: string, lineNum: number): string {
  try {
    let resolvedPath = filename;
    if (!fs.existsSync(resolvedPath)) {
      resolvedPath = path.resolve(process.cwd(), "apps/api/src/demos/aws-prod", filename);
    }
    if (!fs.existsSync(resolvedPath)) {
      return "";
    }
    const fileContent = fs.readFileSync(resolvedPath, "utf-8");
    const lines = fileContent.split("\n");
    return lines[lineNum - 1] || "";
  } catch {
    return "";
  }
}

interface RuleDefinition {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
}

const RULES: Record<string, RuleDefinition> = {
  "TF-001": {
    ruleId: "TF-001",
    severity: "critical",
    title: "Database publicly accessible",
    detail: "The RDS instance is set to publicly accessible. This exposes the database port directly to the public internet.",
    fix: "Set publicly_accessible = false inside the resource block.",
  },
  "TF-002": {
    ruleId: "TF-002",
    severity: "high",
    title: "S3 Bucket Public Access Block Missing",
    detail: "S3 bucket does not have an associated aws_s3_bucket_public_access_block configured. This risks bucket leakage.",
    fix: "Add an aws_s3_bucket_public_access_block resource referencing this bucket and set block_public_acls/block_public_policy/ignore_public_acls/restrict_public_buckets to true.",
  },
  "TF-003": {
    ruleId: "TF-003",
    severity: "high",
    title: "IAM Policy Wildcard Privileges",
    detail: "The IAM policy contains '*' for actions or resources, granting overly broad access rights.",
    fix: "Restrict Action and Resource keys to the narrowest set of permissions required.",
  },
  "TF-004": {
    ruleId: "TF-004",
    severity: "critical",
    title: "Insecure Port Open to the Internet",
    detail: "Security group opens port 22 (SSH) or 3389 (RDP) to the entire internet (0.0.0.0/0).",
    fix: "Restrict ingress blocks for port 22/3389 to known CIDR ranges instead of 0.0.0.0/0.",
  },
  "TF-005": {
    ruleId: "TF-005",
    severity: "medium",
    title: "IMDSv1 enabled on EC2 instance",
    detail: "The EC2 instance allows IMDSv1. Metadata access should be restricted to IMDSv2 to prevent SSRF credential exfiltration.",
    fix: "Add a metadata_options block with http_tokens = \"required\".",
  },
  "TF-006": {
    ruleId: "TF-006",
    severity: "medium",
    title: "RDS Deletion Protection Disabled",
    detail: "RDS instance or database cluster has deletion protection disabled. This makes it vulnerable to accidental deletion.",
    fix: "Set deletion_protection = true in the RDS resource properties.",
  },
  "TF-007": {
    ruleId: "TF-007",
    severity: "medium",
    title: "CloudTrail log file validation disabled",
    detail: "CloudTrail does not have enable_log_file_validation activated, making logs susceptible to silent tampering.",
    fix: "Set enable_log_file_validation = true on the aws_cloudtrail resource.",
  },
  "TF-008": {
    ruleId: "TF-008",
    severity: "low",
    title: "KMS Key Rotation Disabled",
    detail: "KMS encryption key does not have rotation enabled.",
    fix: "Set enable_key_rotation = true on the aws_kms_key resource.",
  },
  "TF-009": {
    ruleId: "TF-009",
    severity: "high",
    title: "Insecure Load Balancer Listener (HTTP)",
    detail: "The Application Load Balancer listener is configured to use protocol HTTP (port 80) without redirection to HTTPS.",
    fix: "Change protocol to HTTPS (port 443) and associate a valid SSL certificate.",
  },
  "TF-010": {
    ruleId: "TF-010",
    severity: "high",
    title: "Overly broad IAM Trust Policy",
    detail: "The IAM role trust policy allows wildcard '*' principal access, letting any entity assume this role.",
    fix: "Limit the principal statement to specific AWS accounts, users, or OIDC identity providers.",
  },
  "TF-011": {
    ruleId: "TF-011",
    severity: "medium",
    title: "S3 Bucket Encryption Disabled",
    detail: "The S3 bucket is missing server-side encryption configuration, which could expose data at rest.",
    fix: "Add an aws_s3_bucket_server_side_encryption_configuration resource targeting this bucket.",
  },
  "TF-012": {
    ruleId: "TF-012",
    severity: "critical",
    title: "Security Group allows all traffic",
    detail: "A Security Group rule allows all protocols (-1) and all ports to 0.0.0.0/0.",
    fix: "Specify strict protocol types (e.g. tcp/udp) and restrict the CIDR list.",
  },
  "TF-013": {
    ruleId: "TF-013",
    severity: "low",
    title: "Lambda concurrency limits missing",
    detail: "Lambda function is missing reserved concurrent execution configurations, which can lead to starvation.",
    fix: "Specify reserved_concurrent_executions in the Lambda properties.",
  },
  "TF-014": {
    ruleId: "TF-014",
    severity: "medium",
    title: "ECR Image Scanning Disabled",
    detail: "ECR repository does not scan images on push, which could allow known vulnerabilities in container images to go unnoticed.",
    fix: "Add image_scanning_configuration { scan_on_push = true } to the resource.",
  },
  "TF-015": {
    ruleId: "TF-015",
    severity: "medium",
    title: "ElastiCache at-rest encryption disabled",
    detail: "The ElastiCache replication group does not encrypt data stored in memory cache blocks.",
    fix: "Set at_rest_encryption_enabled = true on the replication group.",
  },
  "TF-016": {
    ruleId: "TF-016",
    severity: "medium",
    title: "VPC Flow Logs Disabled",
    detail: "The VPC does not have Flow Logs enabled, limiting network traffic visibility for security auditing.",
    fix: "Create an aws_vpc_flow_log resource pointing to the VPC ID.",
  },
  "TF-017": {
    ruleId: "TF-017",
    severity: "low",
    title: "RDS Backup Retention Period too short",
    detail: "RDS backup retention is set to 7 days or fewer, reducing recovery windows in the event of failure.",
    fix: "Set backup_retention_period to 8 or more days.",
  },
  "TF-018": {
    ruleId: "TF-018",
    severity: "critical",
    title: "Static IAM Access Credentials in code",
    detail: "The aws_iam_access_key resource generates static access keys, exposing persistent credentials to source control.",
    fix: "Remove static access keys and migrate to AWS IAM Roles Anywhere or AWS IAM Identity Center.",
  },
  "TF-019": {
    ruleId: "TF-019",
    severity: "low",
    title: "SQS Queue Unencrypted",
    detail: "The SQS queue is not encrypted using KMS key management service.",
    fix: "Add a kms_master_key_id property to the aws_sqs_queue resource.",
  },
  "TF-020": {
    ruleId: "TF-020",
    severity: "medium",
    title: "EKS Cluster Control Plane logging disabled",
    detail: "EKS cluster does not write audit, api, authenticator, or controller logs to CloudWatch.",
    fix: "Specify enabled_cluster_log_types = [\"api\", \"audit\", \"authenticator\"] on the cluster.",
  },
};

/**
 * Runs Layer 1 rule checks on the parsed HCL Intermediate Representation.
 */
export function checkRules(ir: TerraformIR): AgentWarning[] {
  const warnings: AgentWarning[] = [];

  // Map resources by type for multi-resource correlations
  const resourcesByType = new Map<string, TerraformResource[]>();
  for (const r of ir.resources) {
    if (!resourcesByType.has(r.resourceType)) {
      resourcesByType.set(r.resourceType, []);
    }
    resourcesByType.get(r.resourceType)!.push(r);
  }

  // Pre-load relationships for S3 Public Access Blocks and VPC Flow logs
  const s3AccessBlocks = resourcesByType.get("aws_s3_bucket_public_access_block") || [];
  const s3EncryptionConfigs = resourcesByType.get("aws_s3_bucket_server_side_encryption_configuration") || [];
  const vpcFlowLogs = resourcesByType.get("aws_vpc_flow_log") || [];

  for (const r of ir.resources) {
    const props = r.properties || {};
    const refId = `${r.resourceType}.${r.resourceName}`;
    const sourceRef = `${r.file}:${r.line}`;
    const localId = `tf-${r.resourceName}`;

    // --- TF-001: RDS public accessibility ---
    if (r.resourceType === "aws_db_instance" && props.publicly_accessible === true) {
      const originalLine = getOriginalLine(r.file, r.line);
      const indent = originalLine.match(/^\s*/)?.[0] || "  ";
      const fixDiff = originalLine ? {
        before: originalLine,
        after: `${indent}publicly_accessible = false`,
        language: "hcl"
      } : undefined;
      warnings.push(createWarning("TF-001", sourceRef, [localId], fixDiff));
    }

    // --- TF-002: S3 public block missing ---
    if (r.resourceType === "aws_s3_bucket") {
      const hasBlock = s3AccessBlocks.some(block => {
        const blockBucket = block.properties?.bucket;
        return blockBucket && (
          blockBucket.includes(refId) || 
          blockBucket.includes(r.resourceName)
        );
      });
      if (!hasBlock) {
        warnings.push(createWarning("TF-002", sourceRef, [localId]));
      }
    }

    // --- TF-003: IAM Policy wildcard privilege ---
    if (r.resourceType === "aws_iam_policy" || r.resourceType === "aws_iam_role_policy") {
      const policyContent = JSON.stringify(props.policy || "");
      if (policyContent.includes('"Action"\\s*:\\s*"*"') || policyContent.includes('"Resource"\\s*:\\s*"*"')) {
        warnings.push(createWarning("TF-003", sourceRef, [localId]));
      }
    }

    // --- TF-004: Insecure ports open ---
    if (r.resourceType === "aws_security_group" || r.resourceType === "aws_security_group_rule") {
      const ingresses = props.ingress ? (Array.isArray(props.ingress) ? props.ingress : [props.ingress]) : [];
      
      const checkIngress = (ing: any) => {
        const fromPort = ing.from_port;
        const toPort = ing.to_port;
        const cidrs = ing.cidr_blocks ? (Array.isArray(ing.cidr_blocks) ? ing.cidr_blocks : [ing.cidr_blocks]) : [];

        const hasWildcardCidr = cidrs.some((c: any) => c === "0.0.0.0/0");
        const isOpenSSH = (fromPort === 22 || toPort === 22 || (fromPort <= 22 && toPort >= 22));
        const isOpenRDP = (fromPort === 3389 || toPort === 3389 || (fromPort <= 3389 && toPort >= 3389));

        return hasWildcardCidr && (isOpenSSH || isOpenRDP);
      };

      if (r.resourceType === "aws_security_group_rule" && props.type === "ingress") {
        if (checkIngress(props)) {
          warnings.push(createWarning("TF-004", sourceRef, [localId]));
        }
      } else {
        const hasOpen = ingresses.some(checkIngress);
        if (hasOpen) {
          warnings.push(createWarning("TF-004", sourceRef, [localId]));
        }
      }
    }

    // --- TF-005: IMDSv1 on EC2 instance ---
    if (r.resourceType === "aws_instance") {
      const httpTokens = props.metadata_options?.http_tokens;
      if (httpTokens !== "required") {
        warnings.push(createWarning("TF-005", sourceRef, [localId]));
      }
    }

    // --- TF-006: RDS deletion protection ---
    if ((r.resourceType === "aws_db_instance" || r.resourceType === "aws_rds_cluster") && props.deletion_protection === false) {
      warnings.push(createWarning("TF-006", sourceRef, [localId]));
    }

    // --- TF-007: CloudTrail validation ---
    if (r.resourceType === "aws_cloudtrail" && props.enable_log_file_validation === false) {
      warnings.push(createWarning("TF-007", sourceRef, [localId]));
    }

    // --- TF-008: KMS key rotation ---
    if (r.resourceType === "aws_kms_key" && props.enable_key_rotation !== true) {
      warnings.push(createWarning("TF-008", sourceRef, [localId]));
    }

    // --- TF-009: Insecure ALB listener ---
    if (r.resourceType === "aws_lb_listener") {
      const port = props.port;
      const protocol = props.protocol;
      if (protocol === "HTTP" || port === 80) {
        // Double check if redirect is present
        const defaultAction = props.default_action || {};
        const isRedirect = defaultAction.type === "redirect" && defaultAction.redirect?.protocol === "HTTPS";
        if (!isRedirect) {
          warnings.push(createWarning("TF-009", sourceRef, [localId]));
        }
      }
    }

    // --- TF-011: S3 Bucket Encryption ---
    if (r.resourceType === "aws_s3_bucket") {
      const hasEncryption = s3EncryptionConfigs.some(config => {
        const configBucket = config.properties?.bucket;
        return configBucket && (
          configBucket.includes(refId) || 
          configBucket.includes(r.resourceName)
        );
      });
      if (!hasEncryption && !props.server_side_encryption_configuration) {
        warnings.push(createWarning("TF-011", sourceRef, [localId]));
      }
    }

    // --- TF-012: Security group all traffic to wildcard ---
    if (r.resourceType === "aws_security_group" || r.resourceType === "aws_security_group_rule") {
      const checkAllTraffic = (ing: any) => {
        const protocol = ing.protocol;
        const cidrs = ing.cidr_blocks ? (Array.isArray(ing.cidr_blocks) ? ing.cidr_blocks : [ing.cidr_blocks]) : [];
        const hasWildcardCidr = cidrs.some((c: any) => c === "0.0.0.0/0");
        return hasWildcardCidr && (protocol === "-1" || protocol === "all");
      };

      if (r.resourceType === "aws_security_group_rule" && props.type === "ingress") {
        if (checkAllTraffic(props)) {
          warnings.push(createWarning("TF-012", sourceRef, [localId]));
        }
      } else {
        const ingresses = props.ingress ? (Array.isArray(props.ingress) ? props.ingress : [props.ingress]) : [];
        if (ingresses.some(checkAllTraffic)) {
          warnings.push(createWarning("TF-012", sourceRef, [localId]));
        }
      }
    }

    // --- TF-013: Lambda concurrency ---
    if (r.resourceType === "aws_lambda_function" && props.reserved_concurrent_executions === undefined) {
      warnings.push(createWarning("TF-013", sourceRef, [localId]));
    }

    // --- TF-014: ECR Scan on push ---
    if (r.resourceType === "aws_ecr_repository") {
      const scanOnPush = props.image_scanning_configuration?.scan_on_push;
      if (scanOnPush !== true) {
        warnings.push(createWarning("TF-014", sourceRef, [localId]));
      }
    }

    // --- TF-015: ElastiCache encryption ---
    if (r.resourceType === "aws_elasticache_replication_group" && props.at_rest_encryption_enabled !== true) {
      warnings.push(createWarning("TF-015", sourceRef, [localId]));
    }

    // --- TF-016: VPC Flow Logs missing ---
    if (r.resourceType === "aws_vpc") {
      const hasFlowLogs = vpcFlowLogs.some(log => {
        const logVpc = log.properties?.vpc_id;
        return logVpc && (
          logVpc.includes(refId) || 
          logVpc.includes(r.resourceName)
        );
      });
      if (!hasFlowLogs) {
        warnings.push(createWarning("TF-016", sourceRef, [localId]));
      }
    }

    // --- TF-017: RDS backup retention ---
    if (r.resourceType === "aws_db_instance" && props.backup_retention_period !== undefined && props.backup_retention_period <= 7) {
      warnings.push(createWarning("TF-017", sourceRef, [localId]));
    }

    // --- TF-018: Static IAM key in code ---
    if (r.resourceType === "aws_iam_access_key") {
      warnings.push(createWarning("TF-018", sourceRef, [localId]));
    }

    // --- TF-019: SQS unencrypted queue ---
    if (r.resourceType === "aws_sqs_queue" && props.kms_master_key_id === undefined) {
      warnings.push(createWarning("TF-019", sourceRef, [localId]));
    }

    // --- TF-020: EKS logging disabled ---
    if (r.resourceType === "aws_eks_cluster" && !props.enabled_cluster_log_types) {
      warnings.push(createWarning("TF-020", sourceRef, [localId]));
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
