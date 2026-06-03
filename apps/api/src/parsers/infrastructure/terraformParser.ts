import { 
  AgentInput, 
  AgentOutput, 
  AgentNode, 
  AgentEdge, 
  AgentWarning, 
  AgentSuggestion,
  Severity,
  NodeCategory
} from "@drawsys/shared";
import { parseHCL, TerraformIR, TerraformResource } from "../../parser/hcl";
import { checkRules } from "../../rules/terraformRules";
import { callLLMParser } from "../../llmClient";

/**
 * Maps a Terraform resource type to a corresponding visual category.
 */
function getCategory(type: string): NodeCategory {
  if (type.includes("vpc") || type.includes("subnet") || type.includes("route_table") || type.includes("internet_gateway")) {
    return "network";
  }
  if (type.includes("db_instance") || type.includes("rds_cluster") || type.includes("dynamodb_table") || type.includes("elasticache")) {
    return "database";
  }
  if (type.includes("instance") || type.includes("launch_configuration") || type.includes("autoscaling_group")) {
    return "compute";
  }
  if (type.includes("s3_bucket") || type.includes("efs_file_system")) {
    return "storage";
  }
  if (type.includes("queue") || type.includes("sns_topic")) {
    return "queue";
  }
  if (type.includes("security_group") || type.includes("iam_")) {
    return "security";
  }
  if (type.includes("lb") || type.includes("listener") || type.includes("api_gateway")) {
    return "ingress";
  }
  if (type.includes("cloudwatch") || type.includes("sns_topic") || type.includes("prometheus") || type.includes("grafana")) {
    return "monitor";
  }
  return "compute";
}

/**
 * Gets a human-readable service name for a Terraform resource type.
 */
function getHumanLabel(type: string): string {
  const mapping: Record<string, string> = {
    aws_vpc: "Amazon VPC",
    aws_subnet: "VPC Subnet",
    aws_instance: "EC2 Instance",
    aws_autoscaling_group: "Auto Scaling Group",
    aws_s3_bucket: "Amazon S3",
    aws_db_instance: "Amazon RDS",
    aws_rds_cluster: "Amazon Aurora",
    aws_dynamodb_table: "Amazon DynamoDB",
    aws_sqs_queue: "Amazon SQS",
    aws_sns_topic: "Amazon SNS",
    aws_lb: "ALB Load Balancer",
    aws_security_group: "Security Group",
    aws_kms_key: "KMS Key",
    aws_elasticache_replication_group: "ElastiCache Cluster",
    aws_eks_cluster: "Amazon EKS",
    aws_lambda_function: "AWS Lambda",
  };
  return mapping[type] || type;
}

/**
 * Runs the Terraform Specialist Agent.
 */
export async function runTerraformParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];

  // Parse each uploaded file
  const parsedFiles = input.files.map((file) => {
    const ir = parseHCL(file.content, file.filename);
    file.ir = ir as any;
    if (ir.parseErrors.length > 0) {
      parseErrors.push(...ir.parseErrors);
    }
    return ir;
  });

  // Combine intermediate representation structures
  const combinedIR: TerraformIR = {
    type: "terraform",
    resources: [],
    variables: {},
    locals: {},
    outputs: {},
    providers: [],
    modules: [],
    data: [],
    parseErrors: [],
  };

  for (const ir of parsedFiles) {
    combinedIR.resources.push(...ir.resources);
    Object.assign(combinedIR.variables, ir.variables);
    Object.assign(combinedIR.locals, ir.locals);
    Object.assign(combinedIR.outputs, ir.outputs);
    combinedIR.providers.push(...ir.providers);
    combinedIR.modules.push(...ir.modules);
    combinedIR.data.push(...ir.data);
  }

  // Layer 1: Run deterministic security rules
  const deterministicWarnings = checkRules(combinedIR);

  // Initialize output elements
  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [...deterministicWarnings];
  let suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.drawsysMode === "agentic" && provider && apiKey) {
    // --- Layer 2: LLM Agentic analysis ---
    try {
      const systemPrompt = `You are the Drawsys Terraform Specialist Agent. Analyze the uploaded Terraform config files.
Return a valid JSON object matching the Drawsys AgentOutput schema:
{
  "nodes": [
    { "id": "tf-...", "label": "Amazon ...", "sublabel": "...", "category": "compute|storage|network|database|ingress|queue|monitor|security", "sourceRef": "file:line" }
  ],
  "edges": [
    { "from": "tf-...", "to": "tf-...", "label": "..." }
  ],
  "warnings": [
    { "ruleId": "TF-...", "severity": "critical|high|medium|low", "title": "...", "detail": "...", "sourceRef": "file:line", "nodeIds": ["tf-..."] }
  ],
  "suggestions": [
    { "icon": "💡", "title": "...", "detail": "...", "category": "cost|performance|reliability|observability|security" }
  ]
}

Ensure you link any warnings to the created node IDs.`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response) {
        nodes = response.nodes || [];
        edges = response.edges || [];
        if (response.warnings) {
          warnings.push(...response.warnings);
        }
        suggestions = response.suggestions || [];
      }
    } catch (err: any) {
      parseErrors.push(`LLM analysis failed: ${err.message}. Falling back to rule engine mapping.`);
    }
  }

  // Fallback / Default Mapping if Gemini was not run or failed
  if (nodes.length === 0) {
    // Unique list of resources
    const mappedNodesMap = new Map<string, AgentNode>();

    for (const r of combinedIR.resources) {
      const localId = `tf-${r.resourceName}`;
      const cat = getCategory(r.resourceType);

      // Extract details for sublabel
      let sublabel = r.resourceType;
      const props = r.properties || {};
      if (r.resourceType === "aws_db_instance") {
        sublabel = `${props.engine || "db"} · ${props.instance_class || "default"}`;
      } else if (r.resourceType === "aws_instance") {
        sublabel = `${props.instance_type || "t3.micro"}`;
      } else if (r.resourceType === "aws_vpc") {
        sublabel = `${props.cidr_block || "10.0.0.0/16"}`;
      } else if (r.resourceType === "aws_s3_bucket") {
        sublabel = `Private bucket`;
      }

      mappedNodesMap.set(localId, {
        id: localId,
        label: getHumanLabel(r.resourceType),
        sublabel,
        category: cat,
        suggestedX: 0, // coordinates calculated by synthesis engine
        suggestedY: 0,
        sourceRef: `${r.file}:${r.line}`,
      });
    }

    nodes = Array.from(mappedNodesMap.values());

    // Generate edges from dependencies
    for (const r of combinedIR.resources) {
      const currentId = `tf-${r.resourceName}`;
      for (const dep of r.dependencies) {
        // dep is something like "aws_vpc.main" or "aws_subnet.private"
        const depParts = dep.split(".");
        if (depParts.length >= 2) {
          const depName = depParts[1];
          const depId = `tf-${depName}`;
          if (mappedNodesMap.has(depId) && mappedNodesMap.has(currentId)) {
            edges.push({
              from: depId,
              to: currentId,
            });
          }
        }
      }
    }

    // Dedup warning lists (ensure only unique warnings by rule ID and resource target)
    const seenWarnings = new Set<string>();
    warnings = warnings.filter(w => {
      const key = `${w.ruleId}-${w.nodeIds.join(",")}`;
      if (seenWarnings.has(key)) return false;
      seenWarnings.add(key);
      return true;
    });

    // Provide default optimization suggestions based on resources in scope
    if (input.options.includeOptimizations) {
      const hasS3 = combinedIR.resources.some(r => r.resourceType === "aws_s3_bucket");
      const hasRDS = combinedIR.resources.some(r => r.resourceType === "aws_db_instance");
      const hasVPC = combinedIR.resources.some(r => r.resourceType === "aws_vpc");

      if (hasS3) {
        suggestions.push({
          icon: "💡",
          title: "S3 Intelligent-Tiering Lifecycle Rules",
          detail: "Add an S3 lifecycle configuration policy to automatically archive inactive assets and save up to 68% in storage costs.",
          category: "cost",
        });
      }
      if (hasRDS) {
        suggestions.push({
          icon: "⚡",
          title: "RDS Performance Insights",
          detail: "Enable RDS Performance Insights to get CPU load diagnostics without affecting runtime throughput.",
          category: "performance",
        });
      }
      if (hasVPC && hasS3) {
        suggestions.push({
          icon: "💡",
          title: "Configure VPC S3 Endpoints",
          detail: "Add a gateway endpoint route to direct S3 traffic internally, eliminating NAT Gateway bandwidth charges.",
          category: "cost",
        });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "terraform",
    nodes,
    edges,
    warnings,
    suggestions,
    metadata: {
      confidence: provider ? 0.95 : 0.85,
      parseErrors,
      truncated: false,
      durationMs,
    },
  };
}


