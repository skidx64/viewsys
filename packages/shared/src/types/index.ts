export type IaCFormat =
  | "terraform"
  | "pulumi"
  | "cdk"
  | "ansible"
  | "helm"
  | "kubernetes"
  | "docker"
  | "cloudformation";

export type PipelineFormat =
  | "airflow"
  | "dbt"
  | "dagster"
  | "prefect"
  | "spark"
  | "glue"
  | "laravel"
  | "express"
  | "django"
  | "springboot"
  | "nestjs"
  | "rails";

export type Severity = "critical" | "high" | "medium" | "low";

export type NodeCategory =
  | "compute"
  | "storage"
  | "network"
  | "database"
  | "queue"
  | "security"
  | "monitor"
  | "ingress"
  | "service"
  | "namespace"
  | "container"
  | "source"
  | "transform"
  | "aggregate"
  | "validate"
  | "orchestrate"
  | "sink"
  | "ml_feature"
  | "alert"
  | "external";

// --- Agent Input/Output interfaces ---

export interface AgentFile {
  filename: string;
  format: string;
  content: string; // raw file text
  ir: Record<string, unknown>; // parsed intermediate representation
}

export interface AgentInput {
  agentId: string;
  format: string;
  files: AgentFile[];
  options: {
    maxNodes: number;
    minSeverity: Severity;
    includeOptimizations: boolean;
    viewsysMode?: "regular" | "agentic";
    geminiKey?: string;
    anthropicKey?: string;
  };
  sessionId: string;
}

export interface AgentNode {
  id: string; // unique within agent
  label: string;
  sublabel: string;
  category: NodeCategory;
  suggestedX: number;
  suggestedY: number;
  sourceRef: string;
  description?: string;
  framework?: string;
  designPatterns?: string[];
  dbOrms?: string[];
  authSecurity?: string[];
}

export interface AgentEdge {
  from: string;
  to: string;
  label?: string;
}

export interface AgentGroup {
  id: string;
  label: string;
  nodes: string[];
}

export interface AgentWarning {
  ruleId: string; // e.g. "TF-001"
  severity: Severity;
  title: string;
  detail: string;
  fix?: string;
  fixDiff?: { before: string; after: string; language: string };
  sourceRef: string; // file:line reference
  nodeIds: string[]; // agent-local node ids
}

export interface AgentSuggestion {
  icon: string;
  title: string;
  detail: string;
  category: "cost" | "reliability" | "performance" | "observability" | "security";
}

export interface CrossFileRef {
  fromNodeId: string;
  toResourceName: string;
  refType: "depends_on" | "uses" | "mounts" | "references";
}

export interface AgentOutput {
  agentId: string;
  format: string;
  nodes: AgentNode[];
  edges: AgentEdge[];
  groups?: AgentGroup[];
  warnings: AgentWarning[];
  suggestions: AgentSuggestion[];
  crossFileRefs?: CrossFileRef[];
  metadata: {
    confidence: number;
    parseErrors: string[];
    truncated: boolean;
    durationMs: number;
  };
}

// --- Synthesized Diagram interfaces ---

export interface DiagramNode {
  id: string; // globally unique e.g., "terraform-tf-vpc"
  label: string;
  sublabel: string;
  category: NodeCategory;
  x: number;
  y: number;
  agentId: string;
  sourceRef: string;
  isUserPlaced?: boolean;
  description?: string;
  framework?: string;
  designPatterns?: string[];
  dbOrms?: string[];
  authSecurity?: string[];
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  crossAgent?: boolean;
}

export interface DiagramGroup {
  id: string;
  label: string;
  nodes: string[];
  color: string;
  agentId?: string;
}

export interface SecurityWarning {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  fix?: string;
  fixDiff?: { before: string; after: string; language: string };
  sourceRef: string;
  references?: string[];
  nodeIds: string[];
  agentId: string;
}

export interface OptimizationSuggestion {
  icon: string;
  title: string;
  detail: string;
  category: "cost" | "reliability" | "performance" | "observability" | "security";
  agentId: string;
}

export interface AgentSummary {
  agentId: string;
  format: string;
  status: "complete" | "timeout" | "error" | "skipped";
  durationMs: number;
  nodeCount: number;
  warningCount: number;
  confidence: number;
}

export interface DiagramData {
  title: string;
  fileType: IaCFormat | PipelineFormat | "mixed";
  diagramType: "infrastructure" | "pipeline" | "mixed";
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  groups?: DiagramGroup[];
  warnings: SecurityWarning[];
  suggestions: OptimizationSuggestion[];
  agents: AgentSummary[];
  metadata: {
    sourceFiles: string[];
    totalResources: number;
    cloudProvider?: "aws" | "gcp" | "azure" | "multi" | "on-prem";
    analysisVersion: string;
    durationMs: number;
    cachedAt?: string;
    partialResults: boolean;
    modifiedFiles?: string[];
    analysisMode?: "regular" | "agentic";
    agenticWarnings?: string[];
  };
}

// --- Collaboration and Session interfaces ---

export interface CollaboratorPresence {
  userId: string;
  name: string;
  color: string;
  cursor: { x: number; y: number } | null;
  selectedNodeId: string | null;
  viewport: { pan: { x: number; y: number }; zoom: number };
  isTyping: boolean;
  isFollowing: string | null;
  role: "owner" | "editor" | "commenter" | "viewer";
  lastSeen: string; // ISO string
}

export interface CollaborationSession {
  diagramId: string;
  participants: CollaboratorPresence[];
  ydoc: string; // base64 encoded Yjs document state
  createdAt: string;
  lastActivityAt: string;
}

export interface UploadedFile {
  id: string;
  name: string;
  detectedFormat: IaCFormat | PipelineFormat | null;
  overriddenFormat?: IaCFormat | PipelineFormat;
  assignedAgentId?: string;
  agentStatus: "pending" | "coming_soon" | "running" | "complete" | "timeout" | "error";
  size: number;
  content: string;
  uploadedAt: string;
  diagramData?: DiagramData;
  error?: string;
}
