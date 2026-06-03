import { AgentWarning, Severity } from "@viewsys/shared";

export interface CloudFormationResource {
  logicalId: string;
  type: string;
  properties?: any;
}

export interface CloudFormationIR {
  file: string;
  line: number;
  resources: CloudFormationResource[];
}

interface RuleDefinition {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  fix: string;
}

const RULES: Record<string, RuleDefinition> = {
  "CFN-001": {
    ruleId: "CFN-001",
    severity: "high",
    title: "Unencrypted S3 Bucket",
    detail: "The CloudFormation template defines an S3 bucket that does not have ServerSideEncryptionConfiguration configured, leaving static data unencrypted.",
    fix: "Add a BucketEncryption configuration block to the S3 Bucket properties.",
  },
  "CFN-002": {
    ruleId: "CFN-002",
    severity: "critical",
    title: "Security Group SSH open to internet",
    detail: "An ingress security rule opens port 22 (SSH) or 3389 (RDP) to the wildcard IP address (0.0.0.0/0).",
    fix: "Restrict CidrIp properties to a specific subnet block range instead of 0.0.0.0/0.",
  },
  "CFN-003": {
    ruleId: "CFN-003",
    severity: "critical",
    title: "RDS Database publicly accessible",
    detail: "The RDS resource block has PubliclyAccessible set to true, exposing the database directly to external networks.",
    fix: "Set PubliclyAccessible to false inside the AWS::RDS::DBInstance Properties schema.",
  },
  "CFN-004": {
    ruleId: "CFN-004",
    severity: "low",
    title: "SQS Queue missing Dead Letter Queue",
    detail: "The SQS queue resource has no RedrivePolicy configured, which can cause processing failures to block the queue.",
    fix: "Add a RedrivePolicy mapping to an aws_sqs_queue Dead Letter Queue (DLQ).",
  },
  "CFN-005": {
    ruleId: "CFN-005",
    severity: "medium",
    title: "Unencrypted RDS or volume storage",
    detail: "An RDS Instance or EBS Volume has StorageEncrypted or Encrypted properties set to false or omitted.",
    fix: "Set StorageEncrypted: true on AWS::RDS::DBInstance and Encrypted: true on AWS::EC2::Volume.",
  },
};

export function checkCloudFormationRules(ir: CloudFormationIR): AgentWarning[] {
  const warnings: AgentWarning[] = [];
  const sourceRef = `${ir.file}:${ir.line}`;

  for (const r of ir.resources) {
    const props = r.properties || {};
    const localId = `cfn-${r.logicalId.toLowerCase()}`;

    // --- CFN-001: Unencrypted S3 Bucket ---
    if (r.type === "AWS::S3::Bucket") {
      if (!props.BucketEncryption || !props.BucketEncryption.ServerSideEncryptionConfiguration) {
        warnings.push(createWarning("CFN-001", sourceRef, [localId]));
      }
    }

    // --- CFN-002: Insecure wildcard SSH/RDP ---
    if (r.type === "AWS::EC2::SecurityGroup") {
      const ingresses = props.SecurityGroupIngress ? (Array.isArray(props.SecurityGroupIngress) ? props.SecurityGroupIngress : [props.SecurityGroupIngress]) : [];
      const hasWildcardSSH = ingresses.some((ing: any) => {
        const fromPort = ing.FromPort;
        const toPort = ing.ToPort;
        const isSSH = fromPort === 22 || toPort === 22 || (fromPort <= 22 && toPort >= 22);
        const isRDP = fromPort === 3389 || toPort === 3389 || (fromPort <= 3389 && toPort >= 3389);
        const isWildcard = ing.CidrIp === "0.0.0.0/0" || ing.CidrIpv6 === "::/0";
        return (isSSH || isRDP) && isWildcard;
      });
      if (hasWildcardSSH) {
        warnings.push(createWarning("CFN-002", sourceRef, [localId]));
      }
    }
    if (r.type === "AWS::EC2::SecurityGroupIngress") {
      const fromPort = props.FromPort;
      const toPort = props.ToPort;
      const isSSH = fromPort === 22 || toPort === 22 || (fromPort <= 22 && toPort >= 22);
      const isRDP = fromPort === 3389 || toPort === 3389 || (fromPort <= 3389 && toPort >= 3389);
      const isWildcard = props.CidrIp === "0.0.0.0/0" || props.CidrIpv6 === "::/0";
      if ((isSSH || isRDP) && isWildcard) {
        warnings.push(createWarning("CFN-002", sourceRef, [localId]));
      }
    }

    // --- CFN-003: Public RDS ---
    if (r.type === "AWS::RDS::DBInstance") {
      if (props.PubliclyAccessible === true || props.PubliclyAccessible === "true") {
        warnings.push(createWarning("CFN-003", sourceRef, [localId]));
      }
    }

    // --- CFN-004: SQS DLQ ---
    if (r.type === "AWS::SQS::Queue") {
      if (!props.RedrivePolicy) {
        warnings.push(createWarning("CFN-004", sourceRef, [localId]));
      }
    }

    // --- CFN-005: Unencrypted Storage ---
    if (r.type === "AWS::RDS::DBInstance") {
      if (props.StorageEncrypted !== true && props.StorageEncrypted !== "true") {
        warnings.push(createWarning("CFN-005", sourceRef, [localId]));
      }
    }
    if (r.type === "AWS::EC2::Volume") {
      if (props.Encrypted !== true && props.Encrypted !== "true") {
        warnings.push(createWarning("CFN-005", sourceRef, [localId]));
      }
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
