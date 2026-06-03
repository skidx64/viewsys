import React, { useState, useRef, useEffect } from "react";
import {
  Layers,
  Upload,
  AlertTriangle,
  Lightbulb,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Settings,
  Sparkles,
  Server,
  HardDrive,
  Activity,
  Shield,
  Database,
  ArrowRightLeft,
  Boxes,
  Network,
  MessageSquare,
  ArrowDown,
  ArrowUp,
  Globe,
  HelpCircle,
  Play,
  Cpu,
  FileText,
} from "lucide-react";
import { DiagramData } from "@drawsys/shared";
import { GIFEncoder, quantize, applyPalette } from "gifenc";

// Category Icons Mapping
const CATEGORY_ICONS: Record<string, React.ComponentType<any>> = {
  compute: Server,
  storage: HardDrive,
  network: Network,
  database: Database,
  queue: MessageSquare,
  security: Shield,
  monitor: Activity,
  ingress: ArrowRightLeft,
  container: Boxes,
  source: ArrowUp,
  sink: ArrowDown,
  external: Globe,
  transform: Sparkles,
  service: Server,
  namespace: Boxes,
  alert: AlertTriangle,
};

const getTier = (agentId: string): "infrastructure" | "pipeline" | "request-flow" => {
  const id = agentId.toLowerCase();
  if (id.includes("airflow") || id.includes("dbt") || id.includes("spark") || id.includes("glue") || id.includes("flink")) {
    return "pipeline";
  }
  if (id.includes("request-flow")) {
    return "request-flow";
  }
  return "infrastructure";
};

const tierXOffsets: Record<"infrastructure" | "pipeline" | "request-flow", number> = {
  "infrastructure": 0,
  "pipeline": 2000,
  "request-flow": 4000,
};

// SVG Branded Tool Logos
const TOOL_LOGOS: Record<string, React.ReactNode> = {
  terraform: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M1.35 6.75L7.65 3.1V10.4L1.35 14.05V6.75Z" fill="#5C4EE5"/>
      <path d="M8.35 2.7L14.65 6.35V13.65L8.35 10V2.7Z" fill="#5C4EE5"/>
      <path d="M8.35 11.3V18.6L14.65 22.25V14.95L8.35 11.3Z" fill="#5C4EE5"/>
      <path d="M15.35 7.15L21.65 10.8V18.1L15.35 14.45V7.15Z" fill="#5C4EE5"/>
    </svg>
  ),
  kubernetes: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 2L20.8 6.3V14.8L12 19L3.2 14.8V6.3L12 2Z" fill="#326CE5"/>
      <circle cx="12" cy="10.5" r="3" fill="#FFF"/>
      <path d="M12 4.5V16.5M6 8L18 13M18 8L6 13" stroke="#326CE5" strokeWidth="1.5"/>
    </svg>
  ),
  docker: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M13.962 6.075h-2.433V3.626h2.433v2.449zm2.934 0h-2.434V3.626h2.434v2.449zm-5.868 0H8.595V3.626h2.433v2.449zm-2.934 0H5.661V3.626h2.433v2.449zm8.802-2.969h-2.433V.657h2.433v2.449zm-2.934 0h-2.434V.657h2.434v2.449zm-2.934 0H8.595V.657h2.433v2.449zm5.868 5.922h-2.433v2.45h2.433V9.028zm-2.934 0h-2.434v2.45h2.434V9.028zm-2.934 0H8.595v2.45h2.433V9.028zm-2.934 0H5.661v2.45h2.433V9.028zm-2.934 0H2.727v2.45h2.433V9.028zM24 13.014c-.161-.03-.325-.05-.487-.06a7.46 7.46 0 00-.737-.023c-.767 0-1.488.22-2.115.603a3.489 3.489 0 00-2.316-1.579c-.067-.008-.135-.015-.203-.021-.865-.082-1.721.144-2.418.634l-.147.104-.08-.172a3.84 3.84 0 00-.814-1.127 4.14 4.14 0 00-2.28-.973c-.097-.012-.195-.022-.294-.029-.982-.072-1.92.203-2.673.774l-.234.177-.168-.242a3.528 3.528 0 00-1.527-1.282 3.633 3.633 0 00-2.253.111l-.18.067-.09-.168C5.234 9.68 4.417 9.176 3.473 9.176c-.23 0-.46.03-.687.09C1.222 9.65.176 10.985.02 12.56a9.582 9.582 0 00-.02 1.34c.038.583.177 1.157.41 1.696a12.016 12.016 0 005.158 5.759C7.458 22.39 9.878 23 12.38 23c6.402 0 11.597-4.48 11.62-10 .002-.033.003-.065.003-.098 0-.083-.004-.165-.01-.247l.007-.027v-.01-.01v-.01h-.006c-.035-.084-.073-.166-.112-.248-.046-.098-.096-.194-.15-.289l.27-.348z" fill="#0db7ed"/>
    </svg>
  ),
  cloudformation: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z" fill="#FF9900"/>
      <path d="M10 17l5-5-5-5v3H6v4h4v3z" fill="#FFF"/>
    </svg>
  ),
  pulumi: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 14h-2v-2h2v2zm0-4h-2V7h2v5z" fill="#F7007F"/>
    </svg>
  ),
  cdk: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 2L2 22h20L12 2z" fill="#FF9900"/>
    </svg>
  ),
  ansible: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <circle cx="12" cy="12" r="11" fill="#1A1A1A" stroke="#FFFFFF" strokeWidth="1.5"/>
      <path d="M12 3L6.5 17h2.2l1.6-4.2h5.4l1.6 4.2h2.2L12 3zm-1.3 7.8L12 6.5l1.3 4.3h-2.6z" fill="#E60000"/>
    </svg>
  ),
  helm: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <circle cx="12" cy="12" r="5" fill="none" stroke="#00B4D8" strokeWidth="2.5"/>
      <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M4.9 19.1l14.2-14.2" stroke="#00B4D8" strokeWidth="2"/>
      <circle cx="12" cy="12" r="2" fill="#00B4D8"/>
    </svg>
  ),
  airflow: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 12c0-3.3 2.7-6 6-6s6 2.7 6 6-2.7 6-6 6h-6v-6z" fill="#00D4FF"/>
      <path d="M12 12c-3.3 0-6-2.7-6-6s2.7-6 6-6 6 2.7 6 6v6z" fill="#00FF87"/>
      <path d="M12 12c0 3.3-2.7 6-6 6s-6-2.7-6-6 2.7-6 6-6h6v6z" fill="#FF8C00"/>
      <path d="M12 12c3.3 0 6 2.7 6 6s-2.7 6-6 6-6-2.7-6-6v-6z" fill="#FF007F"/>
    </svg>
  ),
  dbt: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 2l9 5v10l-9 5-9-5V7l9-5z" fill="#FF5E3A" opacity="0.85"/>
      <path d="M12 2v20M12 12l9-5M12 12L3 7" stroke="#FFF" strokeWidth="1.5"/>
    </svg>
  ),
  spark: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#E25A28"/>
    </svg>
  ),
  glue: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <rect x="4" y="4" width="6" height="6" rx="1" fill="#FF9900"/>
      <rect x="14" y="14" width="6" height="6" rx="1" fill="#FF9900"/>
      <path d="M10 7h4v4h-4z" fill="#FF9900" opacity="0.5"/>
      <path d="M7 10v4h4v-4z" fill="#FF9900" opacity="0.5"/>
    </svg>
  ),
  flink: (
    <svg viewBox="0 0 24 24" width="16" height="16" style={{ display: "inline-block", verticalAlign: "middle" }}>
      <path d="M12 2c5.52 0 10 4.48 10 10s-4.48 10-10 10S2 17.52 2 12 6.48 2 12 2zm1 10h5l-6 8V12h-5l6-8v8z" fill="#E65100"/>
    </svg>
  ),
};

function getToolLogo(agentId: string) {
  const id = agentId.toLowerCase();
  if (id.includes("terraform")) return TOOL_LOGOS.terraform;
  if (id.includes("kubernetes")) return TOOL_LOGOS.kubernetes;
  if (id.includes("docker")) return TOOL_LOGOS.docker;
  if (id.includes("cloudformation")) return TOOL_LOGOS.cloudformation;
  if (id.includes("pulumi")) return TOOL_LOGOS.pulumi;
  if (id.includes("cdk")) return TOOL_LOGOS.cdk;
  if (id.includes("ansible")) return TOOL_LOGOS.ansible;
  if (id.includes("helm")) return TOOL_LOGOS.helm;
  if (id.includes("airflow")) return TOOL_LOGOS.airflow;
  if (id.includes("dbt")) return TOOL_LOGOS.dbt;
  if (id.includes("spark")) return TOOL_LOGOS.spark;
  if (id.includes("glue")) return TOOL_LOGOS.glue;
  if (id.includes("flink")) return TOOL_LOGOS.flink;
  return null;
}

// Color maps by category matching PRD
const CATEGORY_COLORS: Record<string, { bg: string; border: string; text: string; icon: string }> = {
  compute: { bg: "#1e2d4a", border: "#2e6be6", text: "#5b8def", icon: "⚙" },
  storage: { bg: "#2d1f0a", border: "#e67e22", text: "#f39c12", icon: "🗄" },
  network: { bg: "#0a2d2d", border: "#1abc9c", text: "#2ecc71", icon: "⬡" },
  database: { bg: "#0a2d1a", border: "#27ae60", text: "#2ecc71", icon: "◫" },
  queue: { bg: "#2d2a0a", border: "#f1c40f", text: "#f4d03f", icon: "⇢" },
  security: { bg: "#2d0a0a", border: "#e74c3c", text: "#ff6b6b", icon: "🔒" },
  monitor: { bg: "#1a0a2d", border: "#9b59b6", text: "#bb8fce", icon: "◎" },
  ingress: { bg: "#0d1a2d", border: "#3498db", text: "#5dade2", icon: "⇥" },
  container: { bg: "#0d2040", border: "#2980b9", text: "#5dade2", icon: "▣" },
  source: { bg: "#0a1a2d", border: "#5b8def", text: "#7eb3ff", icon: "⬤" },
  transform: { bg: "#1a2d1a", border: "#3fb950", text: "#5dd67a", icon: "⟳" },
  sink: { bg: "#2d1a0a", border: "#f39c12", text: "#f4c842", icon: "◼" },
  external: { bg: "#1a1a1a", border: "#566573", text: "#abb2b9", icon: "◇" },
};

const getRichNodeDetails = (node: any) => {
  let description = node.description || "";
  let framework = node.framework || "";
  let designPatterns = node.designPatterns || [];
  let dbOrms = node.dbOrms || [];
  let authSecurity = node.authSecurity || [];

  // Fallback parsing from sublabel
  if (!framework && node.sublabel) {
    const parts = node.sublabel.split("|").map((p: string) => p.trim());
    parts.forEach((part: string) => {
      const lower = part.toLowerCase();
      // Framework detection
      if (
        lower.includes("react") ||
        lower.includes("next.js") ||
        lower.includes("nextjs") ||
        lower.includes("vue") ||
        lower.includes("angular") ||
        lower.includes("svelte") ||
        lower.includes("solid") ||
        lower.includes("express") ||
        lower.includes("nestjs") ||
        lower.includes("koa") ||
        lower.includes("fastify") ||
        lower.includes("django") ||
        lower.includes("flask") ||
        lower.includes("fastapi") ||
        lower.includes("spring boot") ||
        lower.includes("rails") ||
        lower.includes("laravel")
      ) {
        if (!framework) framework = part;
      }
      // ORM / Data / State / Fetching
      else if (
        lower.includes("sequelize") ||
        lower.includes("typeorm") ||
        lower.includes("prisma") ||
        lower.includes("mongoose") ||
        lower.includes("eloquent") ||
        lower.includes("active record") ||
        lower.includes("activerecord") ||
        lower.includes("hibernate") ||
        lower.includes("jpa") ||
        lower.includes("redux") ||
        lower.includes("zustand") ||
        lower.includes("recoil") ||
        lower.includes("pinia") ||
        lower.includes("mobx") ||
        lower.includes("query") ||
        lower.includes("swr") ||
        lower.includes("apollo") ||
        lower.includes("axios") ||
        lower.includes("postgres") ||
        lower.includes("mysql") ||
        lower.includes("sqlite") ||
        lower.includes("mongodb") ||
        lower.includes("redis")
      ) {
        if (!dbOrms.includes(part)) dbOrms.push(part);
      }
      // Auth & Security
      else if (
        lower.includes("jwt") ||
        lower.includes("session") ||
        lower.includes("passport") ||
        lower.includes("oauth") ||
        lower.includes("saml") ||
        lower.includes("bcrypt") ||
        lower.includes("argon") ||
        lower.includes("helmet") ||
        lower.includes("cors") ||
        lower.includes("auth") ||
        lower.includes("security")
      ) {
        if (!authSecurity.includes(part)) authSecurity.push(part);
      }
      // Design Pattern
      else if (
        lower.includes("mvc") ||
        lower.includes("di") ||
        lower.includes("injection") ||
        lower.includes("repository") ||
        lower.includes("factory") ||
        lower.includes("singleton") ||
        lower.includes("observer") ||
        lower.includes("event") ||
        lower.includes("middleware") ||
        lower.includes("clean") ||
        lower.includes("hexagonal") ||
        lower.includes("cqrs") ||
        lower.includes("routing")
      ) {
        if (!designPatterns.includes(part)) designPatterns.push(part);
      }
      // Catch-all/Default details as pattern or library
      else if (part && part.length > 2) {
        if (!designPatterns.includes(part)) designPatterns.push(part);
      }
    });
  }

  if (!description) {
    const categoryLabel = node.category.charAt(0).toUpperCase() + node.category.slice(1);
    if (framework) {
      description = `${framework}-powered ${categoryLabel} component representing '${node.label}' in the architecture.`;
    } else {
      description = `${categoryLabel} component representing '${node.label}' in the system topology.`;
    }
  }

  return {
    description,
    framework,
    designPatterns: Array.from(new Set(designPatterns)) as string[],
    dbOrms: Array.from(new Set(dbOrms)) as string[],
    authSecurity: Array.from(new Set(authSecurity)) as string[],
  };
};

export default function App() {
  const [diagram, setDiagram] = useState<DiagramData | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"warnings" | "suggestions">("warnings");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [apiHealth, setApiHealth] = useState<{ status: string } | null>(null);
  const [isServerOffline, setIsServerOffline] = useState(false);

  const [expandedWarningId, setExpandedWarningId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [drawsysMode, setDrawsysMode] = useState<"regular" | "agentic">("regular");
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem("geminiKey") || "");
  const [anthropicKey, setAnthropicKey] = useState(() => localStorage.getItem("anthropicKey") || "");

  useEffect(() => {
    localStorage.setItem("drawsysMode", drawsysMode);
  }, [drawsysMode]);

  useEffect(() => {
    localStorage.setItem("geminiKey", geminiKey);
  }, [geminiKey]);

  useEffect(() => {
    localStorage.setItem("anthropicKey", anthropicKey);
  }, [anthropicKey]);

  const getHeaders = () => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    headers["x-topos-mode"] = drawsysMode;
    if (geminiKey) headers["x-gemini-key"] = geminiKey;
    if (anthropicKey) headers["x-anthropic-key"] = anthropicKey;
    return headers;
  };

  // DRAGGED COORDINATES
  const [userCoords, setUserCoords] = useState<Record<string, { x: number; y: number }>>({});
  const [draggedGroupId, setDraggedGroupId] = useState<string | null>(null);
  const groupDragStartCoords = useRef<Record<string, { x: number; y: number }>>({});
  const groupDragStartMouse = useRef({ x: 0, y: 0 });
  const [isDraggingMinimap, setIsDraggingMinimap] = useState(false);

  const ALL_TIERS = ["frontend","backend","security","data","networking","testing","observability","cicd","deployment","infrastructure","notifications","documentation"];
  const [selectedTiers, setSelectedTiers] = useState<string[]>([...ALL_TIERS]);
  const [searchQuery, setSearchQuery] = useState("");
  const [tourStepIndex, setTourStepIndex] = useState<number | null>(null);
  const [tourSteps, setTourSteps] = useState<any[]>([]);

  const isNodeMatchingSearch = (node: any) => {
    if (!node) return false;
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    
    // Fuzzy matching
    const labelMatch = (node.label || "").toLowerCase().includes(query);
    const sublabelMatch = (node.sublabel || "").toLowerCase().includes(query);
    const idMatch = (node.id || "").toLowerCase().includes(query);
    const catMatch = (node.category || "").toLowerCase().includes(query);
    
    if (labelMatch || sublabelMatch || idMatch || catMatch) return true;

    // Simple semantic synonyms
    if ((query === "db" || query === "sql" || query === "postgres" || query === "rds" || query === "mysql") && node.category === "database") {
      return true;
    }
    if ((query === "network" || query === "vpc" || query === "subnet" || query === "security group" || query === "sg") && (node.category === "network" || node.category === "security")) {
      return true;
    }
    if ((query === "compute" || query === "instance" || query === "server" || query === "vm" || query === "ec2") && node.category === "compute") {
      return true;
    }
    if ((query === "ingress" || query === "alb" || query === "elb" || query === "load balancer" || query === "web" || query === "http") && (node.category === "ingress" || node.category === "network")) {
      return true;
    }
    if ((query === "s3" || query === "bucket" || query === "blob" || query === "storage") && node.category === "storage") {
      return true;
    }
    if ((query === "pipeline" || query === "etl" || query === "dag" || query === "airflow") && node.agentId.includes("airflow")) {
      return true;
    }
    if ((query === "stream" || query === "flink" || query === "spark") && (node.agentId.includes("flink") || node.agentId.includes("spark"))) {
      return true;
    }
    if ((query === "api" || query === "route" || query === "handler" || query === "request" || query === "controller") && node.category === "request-flow") {
      return true;
    }

    return false;
  };

  const isNodeModified = (node: any): boolean => {
    if (!diagram || !diagram.metadata || !(diagram.metadata as any).modifiedFiles) return false;
    if (!node.sourceRef) return false;
    const parts = node.sourceRef.split(":");
    const file = parts[0];
    return (diagram.metadata as any).modifiedFiles.some((f: string) => file === f || file.endsWith("/" + f));
  };

  const startTour = () => {
    if (!diagram || filteredNodes.length === 0) return;
    
    // Sort nodes sequentially: left-to-right columns (X), then top-to-bottom (Y)
    const sorted = [...filteredNodes].sort((a, b) => {
      const colA = a.x;
      const colB = b.x;
      if (colA !== colB) return colA - colB;
      return a.y - b.y;
    });

    const steps = sorted.map((node) => {
      let stepDesc = `Part of the ${getNodeTier(node)} layer. `;
      if (node.category === "ingress") {
        stepDesc += "This is an ingress point that accepts external requests and routes them into your system.";
      } else if (node.category === "network" || node.category === "security") {
        stepDesc += "Provides network isolation, security groups, or communication rules.";
      } else if (node.category === "compute" || node.category === "container") {
        stepDesc += "Executes application logic, hosts APIs, or runs containers.";
      } else if (node.category === "database" || node.category === "storage") {
        stepDesc += "Stores persistent application data, files, or state.";
      } else if (node.category === "queue" || node.category === "source") {
        stepDesc += "Handles async message queueing or serves as an upstream data source.";
      } else if (node.category === "sink" || node.category === "transform") {
        stepDesc += "Applies transformations or sinks pipeline outputs to targets.";
      } else {
        stepDesc += `Mapped as a ${node.category} component in the architecture topology.`;
      }

      return {
        nodeId: node.id,
        label: node.label,
        sublabel: node.sublabel,
        category: node.category,
        description: stepDesc,
        x: node.x,
        y: node.y,
      };
    });

    setTourSteps(steps);
    setTourStepIndex(0);
    
    // Select and pan to first node
    const firstNode = steps[0];
    setSelectedNodeId(firstNode.nodeId);
    
    const containerW = canvasRef.current?.clientWidth || 800;
    const containerH = canvasRef.current?.clientHeight || 600;
    setPan({
      x: containerW / 2 - (firstNode.x + 75) * zoom,
      y: containerH / 2 - (firstNode.y + 32) * zoom,
    });
  };

  const nextTourStep = () => {
    if (tourStepIndex === null || tourStepIndex >= tourSteps.length - 1) return;
    const nextIdx = tourStepIndex + 1;
    setTourStepIndex(nextIdx);
    const node = tourSteps[nextIdx];
    setSelectedNodeId(node.nodeId);

    const containerW = canvasRef.current?.clientWidth || 800;
    const containerH = canvasRef.current?.clientHeight || 600;
    setPan({
      x: containerW / 2 - (node.x + 75) * zoom,
      y: containerH / 2 - (node.y + 32) * zoom,
    });
  };

  const prevTourStep = () => {
    if (tourStepIndex === null || tourStepIndex <= 0) return;
    const prevIdx = tourStepIndex - 1;
    setTourStepIndex(prevIdx);
    const node = tourSteps[prevIdx];
    setSelectedNodeId(node.nodeId);

    const containerW = canvasRef.current?.clientWidth || 800;
    const containerH = canvasRef.current?.clientHeight || 600;
    setPan({
      x: containerW / 2 - (node.x + 75) * zoom,
      y: containerH / 2 - (node.y + 32) * zoom,
    });
  };

  const exitTour = () => {
    setTourStepIndex(null);
    setTourSteps([]);
    setSelectedNodeId(null);
    fitToScreen();
  };

  const getOrthogonalPath = (sx: number, sy: number, tx: number, ty: number) => {
    if (Math.abs(ty - sy) < 1) {
      return `M ${sx} ${sy} L ${tx} ${ty}`;
    }

    const mx = sx + (tx - sx) / 2;
    const dy = ty - sy;
    const dx = tx - sx;
    
    const r = Math.min(12, Math.abs(dx) / 2, Math.abs(dy) / 2);
    
    const signX = dx >= 0 ? 1 : -1;
    const signY = dy >= 0 ? 1 : -1;
    
    const rSignX = r * signX;
    const rSignY = r * signY;
    
    const p1x = mx - rSignX;
    const p1y = sy;
    
    const p2x = mx;
    const p2y = sy + rSignY;
    
    const p3x = mx;
    const p3y = ty - rSignY;
    
    const p4x = mx + rSignX;
    const p4y = ty;
    
    return `M ${sx} ${sy} L ${p1x} ${p1y} Q ${mx} ${p1y}, ${p2x} ${p2y} L ${p3x} ${p3y} Q ${mx} ${p4y}, ${p4x} ${p4y} L ${tx} ${ty}`;
  };

  const getNodeTier = (node: any): string => {
    if (!node) return "infrastructure";
    const category = (node.category || "").toLowerCase();
    const label = (node.label || "").toLowerCase();
    const sublabel = (node.sublabel || "").toLowerCase();
    const agentId = (node.agentId || node.parserId || "").toLowerCase();

    if (label.includes("config.ru") || label.includes("settings.py") || label.includes("package.json") || label.includes("pom.xml") || label.includes("build.gradle") || sublabel.includes("onboarding") || sublabel.includes("spec") || sublabel.includes("config")) {
      return "documentation";
    }
    if (label.includes("notification") || label.includes("ses") || label.includes("twilio") || label.includes("sendgrid") || label.includes("slack") || label.includes("stripe") || sublabel.includes("webhook") || sublabel.includes("integration")) {
      return "notifications";
    }
    if (label.includes("test") || sublabel.includes("test") || label.includes("jest") || label.includes("pytest") || label.includes("junit") || sublabel.includes("assurance")) {
      return "testing";
    }
    if (category === "monitor" || category === "alert" || label.includes("cloudwatch") || label.includes("prometheus") || label.includes("grafana") || label.includes("datadog") || label.includes("logging") || label.includes("alert")) {
      return "observability";
    }
    if (label.includes("github actions") || label.includes("pipeline") || label.includes("cicd") || label.includes("jenkins") || label.includes("codepipeline") || agentId.includes("airflow")) {
      return "cicd";
    }
    if (category === "security" || label.includes("iam") || label.includes("cognito") || label.includes("auth0") || label.includes("key") || label.includes("secret") || label.includes("kms") || label.includes("vault") || label.includes("csurf") || label.includes("helmet") || label.includes("filterchain")) {
      return "security";
    }
    if (category === "network" || category === "ingress" || label.includes("vpc") || label.includes("subnet") || label.includes("route") || label.includes("gateway") || label.includes("alb") || label.includes("elb") || label.includes("load balancer") || label.includes("cloudfront") || label.includes("cdn") || agentId.includes("request-flow") || label.includes("routing") || label.includes("router") || label.includes("dispatcherservlet") || label.includes("url resolver")) {
      return "networking";
    }
    if (label.includes("deployment") || label.includes("kubernetes pod") || label.includes("docker-compose service") || label.includes("helm release") || label.includes("container") || category === "container" || label.includes("ecs") || label.includes("eks")) {
      return "deployment";
    }
    if (category === "storage" || category === "database" || category === "queue" || category === "sink" || label.includes("db") || label.includes("postgres") || label.includes("mysql") || label.includes("rds") || label.includes("dynamodb") || label.includes("redis") || label.includes("cache") || label.includes("queue") || label.includes("sqs") || label.includes("sns") || label.includes("kafka") || label.includes("s3") || label.includes("bucket") || agentId.includes("dbt") || agentId.includes("spark") || agentId.includes("glue") || agentId.includes("flink")) {
      return "data";
    }
    if (label.includes("frontend") || label.includes("web") || label.includes("ui") || label.includes("client") || label.includes("dashboard") || label.includes("vite") || label.includes("index.html") || sublabel.includes("client experience") || sublabel.includes("ui")) {
      return "frontend";
    }
    if (category === "compute" || category === "service" || label.includes("api") || label.includes("controller") || label.includes("lambda") || label.includes("server") || sublabel.includes("service") || sublabel.includes("logic")) {
      return "backend";
    }
    return "infrastructure";
  };

  const getNodeProvider = (node: any): string => {
    if (!node) return "Unknown";
    
    const label = (node.label || "").toLowerCase();
    const sublabel = (node.sublabel || "").toLowerCase();
    const id = (node.id || "").toLowerCase();
    const agentId = (node.agentId || "").toLowerCase();
    const sourceRef = (node.sourceRef || "").toLowerCase();

    // 1. Check GCP Indicators first (to avoid generic AWS matches)
    if (
      label.includes("gcp") || sublabel.includes("gcp") || id.includes("gcp") ||
      label.includes("google") || sublabel.includes("google") ||
      label.includes("gcs") || label.includes("bigquery") || label.includes("gke") ||
      sublabel.includes("gcs") || sublabel.includes("bigquery") || sublabel.includes("gke") ||
      sourceRef.includes("google") || sourceRef.includes("gcp") ||
      agentId.includes("gcp")
    ) {
      return "GCP";
    }

    // 2. Check Azure Indicators
    if (
      label.includes("azure") || sublabel.includes("azure") || id.includes("azure") ||
      label.includes("microsoft") || label.includes("aks") ||
      sublabel.includes("aks") ||
      sourceRef.includes("azure") || agentId.includes("azure")
    ) {
      return "Azure";
    }

    // 3. Check AWS Indicators explicitly
    if (
      label.includes("aws") || sublabel.includes("aws") || id.includes("aws") ||
      label.includes("amazon") || sublabel.includes("amazon") ||
      label.includes("s3") || label.includes("rds") || label.includes("vpc") ||
      label.includes("lambda") || label.includes("dynamodb") ||
      sublabel.includes("rds") || sublabel.includes("s3") || sublabel.includes("dynamodb") ||
      agentId.includes("cloudformation") || agentId.includes("cdk") || agentId.includes("glue") ||
      sourceRef.includes("aws") || sourceRef.includes("amazon") || sourceRef.includes("s3")
    ) {
      return "AWS";
    }

    // 4. Check Framework / App indicators
    if (agentId.includes("request-flow")) {
      if (sublabel.includes("express") || id.includes("express")) return "Express.js";
      if (sublabel.includes("laravel") || id.includes("laravel")) return "Laravel";
      if (sublabel.includes("django") || id.includes("django")) return "Django";
      if (sublabel.includes("spring") || id.includes("spring")) return "Spring Boot";
      if (sublabel.includes("nest") || id.includes("nest")) return "NestJS";
      if (sublabel.includes("rails") || id.includes("rails")) return "Ruby on Rails";
      return "Application Framework";
    }

    // 5. Check Data Pipeline / Agent indicators
    if (agentId.includes("airflow")) return "Apache Airflow";
    if (agentId.includes("dbt")) return "dbt Labs";
    if (agentId.includes("spark")) return "Apache Spark";
    if (agentId.includes("flink")) return "Apache Flink";
    if (agentId.includes("glue")) return "AWS Glue";

    // 6. Check Container/Platform platforms
    if (agentId.includes("kubernetes") || sublabel.includes("kubernetes") || sublabel.includes("k8s")) {
      return "Kubernetes";
    }
    if (agentId.includes("docker") || sublabel.includes("docker")) {
      return "Docker";
    }
    if (agentId.includes("ansible")) {
      return "Ansible";
    }
    if (agentId.includes("helm")) {
      return "Helm";
    }
    if (agentId.includes("terraform")) {
      return "HashiCorp Terraform";
    }
    if (agentId.includes("pulumi")) {
      return "Pulumi";
    }

    return "Local System";
  };

  const toggleTier = (tier: string) => {
    if (selectedTiers.includes(tier)) {
      setSelectedTiers(selectedTiers.filter(t => t !== tier));
    } else {
      setSelectedTiers([...selectedTiers, tier]);
    }
  };

  const allTiersSelected = selectedTiers.length === ALL_TIERS.length;
  const toggleAllTiers = () => setSelectedTiers(allTiersSelected ? [] : [...ALL_TIERS]);

  const getTierCount = (tier: string) => {
    if (!diagram) return 0;
    return diagram.nodes.filter((node) => getNodeTier(node) === tier).length;
  };

  // Filter nodes by visual tiers
  const filteredNodes = React.useMemo(() => {
    if (!diagram) return [];
    return diagram.nodes.filter((node) => selectedTiers.includes(getNodeTier(node)));
  }, [diagram, selectedTiers]);

  const fitToScreen = (nodesToFit = filteredNodes) => {
    if (!canvasRef.current || nodesToFit.length === 0) return;

    const containerW = canvasRef.current.clientWidth;
    const containerH = canvasRef.current.clientHeight;

    const xs = nodesToFit.map((n) => n.x);
    const ys = nodesToFit.map((n) => n.y);

    const minX = Math.min(...xs);
    const maxX = Math.max(...xs) + 280;
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys) + 64;

    const graphW = maxX - minX;
    const graphH = maxY - minY;

    const padding = 60;
    const scaleX = (containerW - padding * 2) / (graphW || 1);
    const scaleY = (containerH - padding * 2) / (graphH || 1);
    const newZoom = Math.max(0.3, Math.min(scaleX, scaleY, 1.1));

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    setZoom(newZoom);
    setPan({
      x: containerW / 2 - centerX * newZoom,
      y: containerH / 2 - centerY * newZoom,
    });
  };

  useEffect(() => {
    if (diagram && filteredNodes.length > 0) {
      const timer = setTimeout(() => {
        fitToScreen(filteredNodes);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [diagram?.title, selectedTiers]);

  // Filter edges
  const filteredEdges = React.useMemo(() => {
    if (!diagram) return [];
    const activeNodeIds = new Set(filteredNodes.map((n) => n.id));
    return diagram.edges.filter((e) => activeNodeIds.has(e.from) && activeNodeIds.has(e.to));
  }, [diagram, filteredNodes]);

  // Filter groups
  const filteredGroups = React.useMemo(() => {
    if (!diagram || !diagram.groups) return [];
    const activeNodeIds = new Set(filteredNodes.map((n) => n.id));
    return diagram.groups
      .map((g) => ({
        ...g,
        nodes: g.nodes.filter((nId) => activeNodeIds.has(nId)),
      }))
      .filter((g) => g.nodes.length > 0);
  }, [diagram, filteredNodes]);

  // Filter warnings
  const filteredWarnings = React.useMemo(() => {
    if (!diagram) return [];
    const activeNodeIds = new Set(filteredNodes.map((n) => n.id));
    return diagram.warnings.filter(
      (w) => w.nodeIds.length === 0 || w.nodeIds.some((nId) => activeNodeIds.has(nId))
    );
  }, [diagram, filteredNodes]);

  // Lineage Info computation
  const lineageInfo = React.useMemo(() => {
    if (!selectedNodeId || !diagram) {
      return { upstream: new Set<string>(), downstream: new Set<string>() };
    }
    const upstream = new Set<string>();
    const downstream = new Set<string>();

    const findUpstream = (id: string) => {
      filteredEdges.forEach((edge) => {
        if (edge.to === id && !upstream.has(edge.from)) {
          upstream.add(edge.from);
          findUpstream(edge.from);
        }
      });
    };

    const findDownstream = (id: string) => {
      filteredEdges.forEach((edge) => {
        if (edge.from === id && !downstream.has(edge.to)) {
          downstream.add(edge.to);
          findDownstream(edge.to);
        }
      });
    };

    findUpstream(selectedNodeId);
    findDownstream(selectedNodeId);

    return { upstream, downstream };
  }, [selectedNodeId, diagram, filteredEdges]);

  // Layout nodes with dynamic grid compacting when filtered, keeping swimlanes stacked vertically
  const layoutNodes = React.useMemo(() => {
    if (!diagram || filteredNodes.length === 0) return [];

    // Group nodes by agentId to layout each agent workspace separately
    const agents = Array.from(new Set(filteredNodes.map(n => n.agentId)));
    const processedNodes: any[] = [];

    // Running Y offsets per tier (infrastructure, pipeline, request-flow)
    const runningYOffsets: Record<"infrastructure" | "pipeline" | "request-flow", number> = {
      "infrastructure": 60,
      "pipeline": 60,
      "request-flow": 60,
    };

    // Get base category X coordinates
    const getBaseCategoryX = (cat: string): number => {
      switch (cat) {
        case "ingress": return 100;
        case "network": return 460;
        case "compute":
        case "container":
        case "service":
        case "namespace": return 820;
        case "database":
        case "storage":
        case "queue":
        case "source":
        case "sink": return 1180;
        case "monitor":
        case "security":
        case "external":
        case "alert": return 1540;
        default: return 820;
      }
    };

    agents.forEach((agentId) => {
      const agentNodes = filteredNodes.filter(n => n.agentId === agentId);
      if (agentNodes.length === 0) return;

      const tier = getTier(agentId);
      const startYOffset = runningYOffsets[tier];
      let agentMaxY = startYOffset;

      // Group these nodes by their base column
      const cols = Array.from(new Set(agentNodes.map(n => getBaseCategoryX(n.category)))).sort((a, b) => a - b);
      
      // Map each base column to a compacted column index
      const colMap = new Map<number, number>();
      cols.forEach((colX, idx) => {
        colMap.set(colX, idx);
      });

      // Track how many nodes we've placed in each column to space them vertically
      const colCounts = new Map<number, number>();

      agentNodes.forEach((node) => {
        // If user manually dragged it, respect user offset
        if (userCoords[node.id]) {
          processedNodes.push({
            ...node,
            x: userCoords[node.id].x,
            y: userCoords[node.id].y,
          });
          
          if (userCoords[node.id].y + 64 > agentMaxY) {
            agentMaxY = userCoords[node.id].y + 64;
          }
          return;
        }

        const baseColX = getBaseCategoryX(node.category);
        const colIndex = colMap.get(baseColX) ?? 0;
        
        // Calculate new compacted X
        const xOffset = tierXOffsets[tier];
        const cx = 100 + colIndex * 360 + xOffset;

        // Calculate Y based on column count and vertical swimlane stacking
        const count = colCounts.get(baseColX) || 0;
        const cy = startYOffset + count * 110;
        colCounts.set(baseColX, count + 1);

        if (cy + 64 > agentMaxY) {
          agentMaxY = cy + 64;
        }

        processedNodes.push({
          ...node,
          x: cx,
          y: cy,
        });
      });

      // Update vertical offset for next swimlane/group in this tier
      runningYOffsets[tier] = agentMaxY + 120;
    });

    return processedNodes;
  }, [filteredNodes, userCoords, diagram]);

  // Helper for node opacity & coloring
  const getNodeStyle = (node: any): any => {
    const isSelected = node.id === selectedNodeId;
    const style = CATEGORY_COLORS[node.category] || {
      bg: "var(--bg-tertiary)",
      border: "var(--border-emphasis)",
      text: "var(--text-secondary)",
      icon: "⬡",
    };

    const isTourActive = tourStepIndex !== null;
    const isCurrentTourNode = isTourActive && tourSteps[tourStepIndex]?.nodeId === node.id;

    const isSearchActive = !!searchQuery;
    const matchesSearch = isNodeMatchingSearch(node);

    if (isTourActive) {
      if (isCurrentTourNode) {
        return { ...style, border: "var(--accent)", opacity: 1.0, strokeWidth: 3, isTourActive: true };
      }
      return { ...style, opacity: 0.15, strokeWidth: 1.0 };
    }

    if (isSearchActive) {
      if (matchesSearch) {
        return { ...style, border: isSelected ? "var(--accent)" : style.border, opacity: 1.0, strokeWidth: isSelected ? 2 : 1.5 };
      }
      return { ...style, opacity: 0.15, strokeWidth: 1.0 };
    }

    if (!selectedNodeId) {
      return { ...style, opacity: 1.0, strokeWidth: 1.2 };
    }

    if (isSelected) {
      return { ...style, border: "var(--accent)", opacity: 1.0, strokeWidth: 2 };
    }
    if (lineageInfo.upstream.has(node.id)) {
      return { ...style, border: "#00D4FF", opacity: 1.0, strokeWidth: 2 };
    }
    if (lineageInfo.downstream.has(node.id)) {
      return { ...style, border: "#00FF87", opacity: 1.0, strokeWidth: 2 };
    }

    return { ...style, opacity: 0.15, strokeWidth: 1.0 };
  };

  // Helper for edge opacity, color & animation class
  const getEdgeStyle = (edge: { from: string; to: string }) => {
    const isTourActive = tourStepIndex !== null;
    const isSearchActive = !!searchQuery;

    if (isTourActive) {
      const activeTourNodeId = tourSteps[tourStepIndex]?.nodeId;
      const isConnectedToActive = edge.from === activeTourNodeId || edge.to === activeTourNodeId;
      if (isConnectedToActive) {
        return { opacity: 1.0, stroke: edge.from === activeTourNodeId ? "#00FF87" : "#00D4FF", width: 2.5, className: "" };
      }
      return { opacity: 0.05, stroke: "var(--border-default)", width: 1.0, className: "" };
    }

    if (isSearchActive) {
      const matchesFrom = isNodeMatchingSearch(filteredNodes.find(n => n.id === edge.from));
      const matchesTo = isNodeMatchingSearch(filteredNodes.find(n => n.id === edge.to));
      if (matchesFrom && matchesTo) {
        return { opacity: 0.8, stroke: "var(--border-emphasis)", width: 1.5, className: "" };
      }
      return { opacity: 0.05, stroke: "var(--border-default)", width: 1.0, className: "" };
    }

    if (!selectedNodeId) {
      return { opacity: 0.6, stroke: "var(--border-emphasis)", width: 1.2, className: "" };
    }

    const isUpstream = (edge.to === selectedNodeId && lineageInfo.upstream.has(edge.from)) ||
                       (lineageInfo.upstream.has(edge.from) && lineageInfo.upstream.has(edge.to));

    const isDownstream = (edge.from === selectedNodeId && lineageInfo.downstream.has(edge.to)) ||
                         (lineageInfo.downstream.has(edge.from) && lineageInfo.downstream.has(edge.to));

    if (isUpstream) {
      return { opacity: 1.0, stroke: "#00D4FF", width: 2.5, className: "edge-flow-upstream" };
    }
    if (isDownstream) {
      return { opacity: 1.0, stroke: "#00FF87", width: 2.5, className: "edge-flow-downstream" };
    }

    return { opacity: 0.15, stroke: "var(--border-default)", width: 1.0, className: "" };
  };

  // EXPORT FUNCTIONS
  const loadFrameImage = (svgUrl: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = svgUrl;
    });
  };

  const exportGIF = async (nodesToExport = layoutNodes, filename = diagram?.title || "drawsys-architecture") => {
    const svgElement = canvasRef.current?.querySelector("svg");
    if (!svgElement || nodesToExport.length === 0) return;

    // Create custom lightweight GIF encoder instance
    const gif = GIFEncoder();

    // Bounding box of target nodes
    const xs = nodesToExport.map((n) => n.x);
    const ys = nodesToExport.map((n) => n.y);
    const minX = Math.min(...xs) - 60;
    const maxX = Math.max(...xs) + 280 + 60;
    const minY = Math.min(...ys) - 60;
    const maxY = Math.max(...ys) + 64 + 60;

    const width = maxX - minX;
    const height = maxY - minY;

    // HD Mode (2x resolution scale factor)
    const scale = 2;
    const exportWidth = width * scale;
    const exportHeight = height * scale;

    const canvas = document.createElement("canvas");
    canvas.width = exportWidth;
    canvas.height = exportHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Generate 10 frames of animated connection marching-ants
    for (let frame = 0; frame < 10; frame++) {
      const clonedSvg = svgElement.cloneNode(true) as SVGSVGElement;
      clonedSvg.setAttribute("width", exportWidth.toString());
      clonedSvg.setAttribute("height", exportHeight.toString());
      clonedSvg.setAttribute("viewBox", `${minX} ${minY} ${width} ${height}`);

      // Reset root transform
      const mainGroup = clonedSvg.querySelector("g");
      if (mainGroup) {
        mainGroup.removeAttribute("transform");
      }

      // Highlight connections and animate them with marching dashes
      const paths = clonedSvg.querySelectorAll(".connection-line");
      paths.forEach((path) => {
        const isUpstream = path.classList.contains("edge-flow-upstream");
        const isDownstream = path.classList.contains("edge-flow-downstream");

        if (selectedNodeId) {
          // If a node is selected, keep the selected flow styles
          if (isUpstream) {
            path.setAttribute("stroke", "#00D4FF"); // Upstream flow color
            path.setAttribute("stroke-width", "2.5");
            path.setAttribute("stroke-dasharray", "6,4");
            const offset = (frame / 10) * -20;
            path.setAttribute("stroke-dashoffset", offset.toString());
            path.setAttribute("opacity", "1.0");

            const htmlPath = path as SVGPathElement;
            htmlPath.style.stroke = "#00D4FF";
            htmlPath.style.strokeWidth = "2.5";
            htmlPath.style.strokeDasharray = "6,4";
            htmlPath.style.strokeDashoffset = offset.toString();
            htmlPath.style.opacity = "1.0";
          } else if (isDownstream) {
            path.setAttribute("stroke", "#00FF87"); // Downstream flow color
            path.setAttribute("stroke-width", "2.5");
            path.setAttribute("stroke-dasharray", "6,4");
            const offset = (frame / 10) * -20;
            path.setAttribute("stroke-dashoffset", offset.toString());
            path.setAttribute("opacity", "1.0");

            const htmlPath = path as SVGPathElement;
            htmlPath.style.stroke = "#00FF87";
            htmlPath.style.strokeWidth = "2.5";
            htmlPath.style.strokeDasharray = "6,4";
            htmlPath.style.strokeDashoffset = offset.toString();
            htmlPath.style.opacity = "1.0";
          } else {
            // Unrelated connection lines
            path.setAttribute("stroke", "#30363D");
            path.setAttribute("stroke-width", "1.0");
            path.removeAttribute("stroke-dasharray");
            path.removeAttribute("stroke-dashoffset");
            path.setAttribute("opacity", "0.15");

            const htmlPath = path as SVGPathElement;
            htmlPath.style.stroke = "#30363D";
            htmlPath.style.strokeWidth = "1.0";
            htmlPath.style.removeProperty("stroke-dasharray");
            htmlPath.style.removeProperty("stroke-dashoffset");
            htmlPath.style.opacity = "0.15";
          }
        } else {
          // If no node is selected, animate all connection lines in a uniform flow
          path.setAttribute("stroke", "#00FF87");
          path.setAttribute("stroke-width", "2.0");
          path.setAttribute("stroke-dasharray", "6,4");
          const offset = (frame / 10) * -20;
          path.setAttribute("stroke-dashoffset", offset.toString());
          path.setAttribute("opacity", "0.8");

          const htmlPath = path as SVGPathElement;
          htmlPath.style.stroke = "#00FF87";
          htmlPath.style.strokeWidth = "2.0";
          htmlPath.style.strokeDasharray = "6,4";
          htmlPath.style.strokeDashoffset = offset.toString();
          htmlPath.style.opacity = "0.8";
        }
      });

      const groups = clonedSvg.querySelectorAll("g");
      groups.forEach((g) => {
        g.style.opacity = "1.0";
      });

      // Ensure XHTML namespace is added to foreignObject children to avoid XML parser errors
      const foreignObjects = clonedSvg.querySelectorAll("foreignObject");
      foreignObjects.forEach((fo) => {
        for (let i = 0; i < fo.children.length; i++) {
          const child = fo.children[i];
          if (!child.getAttribute("xmlns")) {
            child.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
          }
        }
      });

      clonedSvg.querySelectorAll("foreignObject svg").forEach((svg) => {
        if (!svg.getAttribute("xmlns")) {
          svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        }
      });

      // Background card color
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("width", "100%");
      rect.setAttribute("height", "100%");
      rect.setAttribute("fill", "#0D1117");
      clonedSvg.insertBefore(rect, clonedSvg.firstChild);

      // Serialize SVG
      const serializer = new XMLSerializer();
      let source = serializer.serializeToString(clonedSvg);

      if (!source.match(/^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)) {
        source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      if (!source.match(/^<svg[^>]+xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/)) {
        source = source.replace(/^<svg/, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
      }

      source = source
        .replaceAll("var(--text-primary)", "#F0F6FC")
        .replaceAll("var(--text-secondary)", "#8B949E")
        .replaceAll("var(--text-muted)", "#484F58")
        .replaceAll("var(--bg-primary)", "#0D1117")
        .replaceAll("var(--bg-secondary)", "#161B22")
        .replaceAll("var(--bg-tertiary)", "#21262D")
        .replaceAll("var(--border-default)", "#30363D")
        .replaceAll("var(--border-emphasis)", "#8B949E")
        .replaceAll("var(--accent)", "#7B61FF")
        .replaceAll("var(--success)", "#3FB950")
        .replaceAll("var(--warning)", "#D29922")
        .replaceAll("var(--danger)", "#F85149")
        .replaceAll("var(--info)", "#58A6FF")
        .replaceAll("var(--font-mono)", "monospace");

      source = '<?xml version="1.0" standalone="no"?>\r\n' + source;
      const svgUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);

      try {
        const img = await loadFrameImage(svgUrl);
        ctx.fillStyle = "#0D1117";
        ctx.fillRect(0, 0, exportWidth, exportHeight);
        ctx.drawImage(img, 0, 0, exportWidth, exportHeight);

        // Write Frame to GIF using color quantization and mapping
        const imageData = ctx.getImageData(0, 0, exportWidth, exportHeight);
        const palette = quantize(imageData.data, 256);
        const indexedPixels = applyPalette(imageData.data, palette);
        gif.writeFrame(indexedPixels, exportWidth, exportHeight, {
          palette,
          delay: 100, // 100ms frame duration
        });
      } catch (err) {
        console.error("Frame export failed", err);
      }
    }

    // Output GIF bytes
    gif.finish();
    const bytes = gif.bytes();
    const blob = new Blob([bytes as any], { type: "image/gif" });
    const dataUrl = URL.createObjectURL(blob);

    const downloadLink = document.createElement("a");
    downloadLink.href = dataUrl;
    downloadLink.download = `${filename}.gif`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    URL.revokeObjectURL(dataUrl);
  };

  const exportGIFForTier = (tierKey: string) => {
    if (!diagram) return;
    const nodesToExport = layoutNodes.filter(n => getNodeTier(n) === tierKey);
    if (nodesToExport.length === 0) return;
    exportGIF(nodesToExport, `${diagram.title || "drawsys"}-${tierKey}`);
  };



  const handleApplyFix = async (w: any) => {
    if (!w.sourceRef || !w.fixDiff) return;
    const parts = w.sourceRef.split(":");
    if (parts.length < 2) return;
    const filePath = parts[0];
    const lineNum = parseInt(parts[1], 10);

    try {
      const response = await fetch("/v1/remediate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filePath,
          lineNum,
          targetContent: w.fixDiff.before,
          replacementContent: w.fixDiff.after,
          demoKey: diagram?.title === "AWS Production Stack" ? "aws-prod" : undefined,
        }),
      });

      if (response.ok) {
        alert("Patch applied successfully!");
        if (diagram?.title === "AWS Production Stack") {
          loadDemo();
        } else if (diagram) {
          setDiagram({
            ...diagram,
            warnings: diagram.warnings.filter((warn) => warn.ruleId !== w.ruleId || warn.sourceRef !== w.sourceRef),
          } as DiagramData);
        }
        setExpandedWarningId(null);
      } else {
        const err = await response.json().catch(() => ({}));
        alert(`Failed to apply fix: ${err.message || "Unknown error"}`);
      }
    } catch (err: any) {
      alert(`Error applying fix: ${err.message}`);
    }
  };



  // Canvas Viewport State
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0 });

  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);

  useEffect(() => {
    zoomRef.current = zoom;
    panRef.current = pan;
  }, [zoom, pan]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheelActive = (e: WheelEvent) => {
      // Prevent browser default zoom/scroll behavior to ensure smooth canvas zoom
      e.preventDefault();

      const zoomFactor = 1.08;
      const factor = e.deltaY < 0 ? zoomFactor : 1 / zoomFactor;

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;

      const nextZoom = Math.max(0.15, Math.min(currentZoom * factor, 3.0));
      const layoutX = (mx - currentPan.x) / currentZoom;
      const layoutY = (my - currentPan.y) / currentZoom;

      setZoom(nextZoom);
      setPan({
        x: mx - layoutX * nextZoom,
        y: my - layoutY * nextZoom,
      });
    };

    canvas.addEventListener("wheel", handleWheelActive, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", handleWheelActive);
    };
  }, []);

  // Draggable node state
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // Fetch health check and agents list on mount
  useEffect(() => {
    fetch("/v1/health")
      .then((res) => res.json())
      .then((data) => {
        setApiHealth(data);
        setIsServerOffline(false);
      })
      .catch(() => {
        setApiHealth({ status: "offline" });
        setIsServerOffline(true);
      });


  }, []);

  const triggerWorkspaceScan = (overrideMode?: "regular" | "agentic") => {
    const activeMode = overrideMode || drawsysMode;
    const urlParams = new URLSearchParams(window.location.search);
    const workspaceParam = urlParams.get("workspace");
    const workspaceQuery = workspaceParam ? `?workspace=${encodeURIComponent(workspaceParam)}` : "";

    setIsAnalyzing(true);
    setAnalysisError(null);
    fetch(`/v1/workspace${workspaceQuery}`, {
      headers: {
        "x-topos-mode": activeMode,
        "x-gemini-key": geminiKey,
        "x-anthropic-key": anthropicKey,
      }
    })
      .then(async (res) => {
        if (res.ok) return res.json();
        const errText = await res.text().catch(() => "");
        let errMsg = `Server returned status ${res.status}`;
        try {
          const parsed = JSON.parse(errText);
          if (parsed.message) errMsg = parsed.message;
        } catch (e) {}
        throw new Error(errMsg);
      })
      .then((data) => {
        if (data && data.nodes) {
          setDiagram(data);
        }
      })
      .catch((err) => {
        console.error("Workspace scan failed:", err);
        setAnalysisError(err.message || "Failed to scan workspace.");
      })
      .finally(() => {
        setIsAnalyzing(false);
      });
  };

  // Fetch workspace once on mount
  useEffect(() => {
    triggerWorkspaceScan("regular");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Start Server-Sent Events (SSE) watcher subscription
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const workspaceParam = urlParams.get("workspace");
    const workspaceQuery = workspaceParam ? `workspace=${encodeURIComponent(workspaceParam)}` : "";
    const keysQuery = `mode=${drawsysMode}&geminiKey=${encodeURIComponent(geminiKey)}&anthropicKey=${encodeURIComponent(anthropicKey)}`;
    const watchQuery = "?" + [workspaceQuery, keysQuery].filter(Boolean).join("&");

    const eventSource = new EventSource(`/v1/watch${watchQuery}`);

    eventSource.onopen = () => {
      setIsServerOffline(false);
      setApiHealth({ status: "ok" });
    };

    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === "update" && payload.data) {
          console.log("SSE Watcher: Received live graph update.");
          setDiagram(payload.data);
        }
      } catch (err) {
        console.error("SSE Watcher: Failed to parse event payload:", err);
      }
    };

    eventSource.onerror = () => {
      console.warn("SSE Watcher: Connection failed. Attempting reconnect...");
      setIsServerOffline(true);
      setApiHealth({ status: "offline" });
    };

    return () => {
      eventSource.close();
    };
  }, [drawsysMode, geminiKey, anthropicKey]);

  // Handle uploaded files
  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsAnalyzing(true);

    try {
      const filesPayload: { filename: string; content: string; format: string }[] = [];

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const content = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsText(file);
        });

        filesPayload.push({
          filename: file.name,
          content,
          format: "auto",
        });
      }

      const response = await fetch("/v1/analyze", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({ files: filesPayload }),
      });

      if (response.ok) {
        const resData = await response.json();
        if (resData.success && resData.data) {
          setDiagram(resData.data);
          setSelectedNodeId(null);
          setUserCoords({});
        } else {
          alert(`Analysis Error: ${resData.message || "Unknown error"}`);
        }
      } else {
        const errData = await response.json().catch(() => ({}));
        alert(`Analysis failed: ${errData.message || response.statusText}`);
      }
    } catch (err: any) {
      console.error(err);
      alert(`Error reading files: ${err.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Load Demo Data
  const loadDemo = async (key: string = "aws-prod") => {
    setIsAnalyzing(true);
    try {
      const response = await fetch(`/v1/demos/${key}`);
      if (response.ok) {
        const data = await response.json();
        setDiagram(data);
        setSelectedNodeId(null);
        setUserCoords({});
      } else {
        throw new Error();
      }
    } catch {
      if (key === "aws-prod") {
        // Fallback fallback if API is not running/accessible
        const fallbackData: DiagramData = {
          title: "AWS Production Stack (Offline)",
          fileType: "terraform",
          diagramType: "infrastructure",
          nodes: [
            {
              id: "terraform-tf-vpc",
              label: "Amazon VPC",
              sublabel: "10.0.0.0/16",
              category: "network",
              x: 260,
              y: 100,
              agentId: "terraform-agent-v1",
              sourceRef: "aws_vpc.main:10",
            },
            {
              id: "terraform-tf-alb",
              label: "Application Load Balancer",
              sublabel: "Internet-facing",
              category: "ingress",
              x: 100,
              y: 100,
              agentId: "terraform-agent-v1",
              sourceRef: "aws_lb.external:25",
            },
            {
              id: "terraform-tf-asg",
              label: "EC2 Auto Scaling Group",
              sublabel: "t3.medium · 2-10 instances",
              category: "compute",
              x: 440,
              y: 100,
              agentId: "terraform-agent-v1",
              sourceRef: "aws_autoscaling_group.web:40",
            },
            {
              id: "terraform-tf-rds",
              label: "Amazon RDS",
              sublabel: "PostgreSQL · db.t3.large",
              category: "database",
              x: 620,
              y: 100,
              agentId: "terraform-agent-v1",
              sourceRef: "aws_db_instance.db:85",
            },
          ],
          edges: [
            { from: "terraform-tf-vpc", to: "terraform-tf-alb", label: "hosts" },
            { from: "terraform-tf-alb", to: "terraform-tf-asg", label: "forwards" },
            { from: "terraform-tf-asg", to: "terraform-tf-rds", label: "queries" },
          ],
          groups: [
            {
              id: "terraform-vpc-group",
              label: "VPC Main",
              nodes: ["terraform-tf-vpc", "terraform-tf-alb", "terraform-tf-asg", "terraform-tf-rds"],
              color: "#7B61FF",
              agentId: "terraform-agent-v1",
            },
          ],
          warnings: [
            {
              ruleId: "TF-002",
              severity: "high",
              title: "S3 Bucket Public Access Block Missing",
              detail: "The S3 bucket 'assets' does not have a public access block configured, which may expose files to the public internet.",
              sourceRef: "aws_s3_bucket.assets:110",
              nodeIds: [],
              agentId: "terraform-agent-v1",
            },
          ],
          suggestions: [
            {
              icon: "💡",
              title: "Configure VPC Endpoints",
              detail: "Route S3 and DynamoDB traffic through private VPC endpoints to reduce NAT gateway costs.",
              category: "cost",
              agentId: "terraform-agent-v1",
            },
          ],
          agents: [
            {
              agentId: "terraform-agent-v1",
              format: "terraform",
              status: "complete",
              durationMs: 120,
              nodeCount: 4,
              warningCount: 1,
              confidence: 0.95,
            },
          ],
          metadata: {
            sourceFiles: ["main.tf"],
            totalResources: 4,
            cloudProvider: "aws",
            analysisVersion: "1.0.0",
            durationMs: 120,
            partialResults: false,
          },
        };
        setDiagram(fallbackData);
      } else {
        alert("Failed to load demo dataset from API.");
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Canvas interaction handlers
  const handleCanvasMouseDown = (e: React.MouseEvent<any>) => {
    setIsPanning(true);
    panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    setSelectedNodeId(null);
  };



  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (isPanning) {
      setPan({
        x: e.clientX - panStart.current.x,
        y: e.clientY - panStart.current.y,
      });
    } else if (draggedNodeId && diagram) {
      // Calculate layout coordinates considering pan and zoom
      const rect = e.currentTarget.getBoundingClientRect();
      const rawX = e.clientX - rect.left - pan.x;
      const rawY = e.clientY - rect.top - pan.y;

      const x = Math.round(rawX / zoom - dragOffset.current.x);
      const y = Math.round(rawY / zoom - dragOffset.current.y);

      setUserCoords((prev) => ({
        ...prev,
        [draggedNodeId]: {
          x: Math.max(20, Math.min(x, 8000)),
          y: Math.max(20, Math.min(y, 5000)),
        },
      }));
    } else if (draggedGroupId && diagram) {
      const dx = (e.clientX - groupDragStartMouse.current.x) / zoom;
      const dy = (e.clientY - groupDragStartMouse.current.y) / zoom;

      setUserCoords((prev) => {
        const next = { ...prev };
        Object.entries(groupDragStartCoords.current).forEach(([nodeId, startPos]) => {
          next[nodeId] = {
            x: Math.round(startPos.x + dx),
            y: Math.round(startPos.y + dy),
          };
        });
        return next;
      });
    }
  };

  const handleCanvasMouseUp = () => {
    setIsPanning(false);
    setDraggedNodeId(null);
    setDraggedGroupId(null);
    setIsDraggingMinimap(false);
  };

  const handleGroupMouseDown = (e: React.MouseEvent, groupId: string) => {
    e.stopPropagation();
    setDraggedGroupId(groupId);
    groupDragStartMouse.current = { x: e.clientX, y: e.clientY };

    // Record the current layout positions of all nodes in this group
    const group = diagram?.groups?.find(g => g.id === groupId);
    if (group && layoutNodes) {
      const coords: Record<string, { x: number; y: number }> = {};
      layoutNodes.forEach(n => {
        if (group.nodes.includes(n.id)) {
          coords[n.id] = { x: n.x, y: n.y };
        }
      });
      groupDragStartCoords.current = coords;
    }
  };

  const updatePanFromMinimap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canvasRef.current || !diagram || layoutNodes.length === 0) return;

    const xs = layoutNodes.map((n) => n.x);
    const ys = layoutNodes.map((n) => n.y);
    const minX = Math.min(...xs) - 150;
    const maxX = Math.max(...xs) + 330;
    const minY = Math.min(...ys) - 150;
    const maxY = Math.max(...ys) + 250;

    const graphW = maxX - minX;
    const graphH = maxY - minY;

    const mapW = 150;
    const mapH = 100;

    const scaleX = mapW / (graphW || 1);
    const scaleY = mapH / (graphH || 1);
    const scale = Math.min(scaleX, scaleY);

    const offsetX = (mapW - graphW * scale) / 2;
    const offsetY = (mapH - graphH * scale) / 2;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(e.clientX - rect.left - offsetX, mapW - offsetX * 2));
    const clickY = Math.max(0, Math.min(e.clientY - rect.top - offsetY, mapH - offsetY * 2));

    const targetLayoutX = clickX / scale + minX;
    const targetLayoutY = clickY / scale + minY;

    const containerW = canvasRef.current.clientWidth;
    const containerH = canvasRef.current.clientHeight;

    setPan({
      x: containerW / 2 - targetLayoutX * zoom,
      y: containerH / 2 - targetLayoutY * zoom,
    });
  };

  const handleMinimapMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setIsDraggingMinimap(true);
    updatePanFromMinimap(e);
  };

  const handleMinimapMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDraggingMinimap) {
      e.stopPropagation();
      updatePanFromMinimap(e);
    }
  };

  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    setSelectedNodeId(nodeId);
    setDraggedNodeId(nodeId);

    // Calculate mouse offset on the clicked node
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const xOffset = (e.clientX - rect.left) / zoom;
    const yOffset = (e.clientY - rect.top) / zoom;

    dragOffset.current = { x: xOffset, y: yOffset };
  };

  const handleZoom = (factor: number) => {
    setZoom((z) => Math.max(0.25, Math.min(z * factor, 2.5)));
  };

  const handleResetZoom = () => {
    fitToScreen();
  };

  const selectedNode = diagram?.nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="app-container">
      {/* Topbar */}
      <header className="topbar">
        <div className="brand-section">
          <span className="brand-icon">⬡</span>
          <span>DRAWSYS</span>
          <span
            style={{
              fontSize: "10px",
              padding: "2px 6px",
              borderRadius: "10px",
              background: "var(--border-emphasis)",
              color: "var(--text-secondary)",
              fontWeight: 500,
            }}
          >
            v1.0.0-phase3
          </span>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              background: "rgba(63, 185, 80, 0.1)",
              border: "1px solid rgba(63, 185, 80, 0.2)",
              padding: "2px 8px",
              borderRadius: "10px",
              fontSize: "10px",
              color: "var(--success)",
              fontWeight: 600,
            }}
          >
            <span
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                background: "var(--success)",
                display: "inline-block",
                boxShadow: "0 0 8px var(--success)",
              }}
            ></span>
            <span>Live Watch Sync Active</span>
          </div>

          {drawsysMode === "agentic" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                background: "rgba(123, 97, 255, 0.15)",
                border: "1px solid rgba(123, 97, 255, 0.4)",
                padding: "2px 8px",
                borderRadius: "10px",
                fontSize: "10px",
                color: "#7B61FF",
                fontWeight: 600,
                boxShadow: "0 0 8px rgba(123, 97, 255, 0.2)",
                animation: "pulse-glowing 2s infinite"
              }}
            >
              <Sparkles size={10} style={{ color: "#7B61FF" }} />
              <span>Agentic Mode Active</span>
            </div>
          )}
        </div>

        {diagram && (
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{diagram.title}</span>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <span
                style={{
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-default)",
                  padding: "2px 8px",
                  borderRadius: "4px",
                  fontSize: "11px",
                  color: "var(--text-secondary)",
                }}
              >
                {filteredNodes.length} Nodes
              </span>
              {filteredWarnings.length > 0 && (
                <span
                  style={{
                    background: "rgba(248, 81, 73, 0.15)",
                    border: "1px solid var(--danger)",
                    padding: "2px 8px",
                    borderRadius: "4px",
                    fontSize: "11px",
                    color: "var(--danger)",
                    fontWeight: 600,
                  }}
                >
                  {filteredWarnings.length} Warnings
                </span>
              )}
              <div style={{ width: "1px", height: "14px", background: "var(--border-default)", margin: "0 4px" }} />
              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <input
                  type="text"
                  placeholder="🔍 Search nodes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    background: "var(--bg-primary)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "4px",
                    padding: "2px 8px",
                    fontSize: "11px",
                    color: "var(--text-primary)",
                    width: "140px",
                    height: "20px",
                    outline: "none",
                  }}
                />
                {searchQuery && (
                  <button 
                    onClick={() => setSearchQuery("")}
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--text-secondary)",
                      fontSize: "10px",
                      cursor: "pointer",
                      marginLeft: "-20px",
                      marginRight: "6px",
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: apiHealth?.status === "ok" ? "var(--success)" : "var(--warning)",
                display: "inline-block",
              }}
            ></span>
            <span style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
              API: {apiHealth?.status === "ok" ? "online" : "offline mode"}
            </span>
          </div>
          <button className="btn" style={{ padding: "4px 8px" }}>
            <Settings size={14} />
          </button>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <div className="main-layout">
        {/* Left Control Panel */}
        <aside className="left-panel">
          <div className="panel-header">
            <span>Control Center</span>
            <Layers size={12} />
          </div>

          {/* Filter Views Card */}
          {diagram && (
            <div className="card" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <h4 style={{ fontSize: "12px", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px" }}>
                <Layers size={13} />
                <span>Filter Views</span>
                <button
                  onClick={toggleAllTiers}
                  style={{
                    marginLeft: "auto",
                    background: allTiersSelected ? "rgba(248, 81, 73, 0.12)" : "rgba(46, 204, 113, 0.12)",
                    border: `1px solid ${allTiersSelected ? "rgba(248, 81, 73, 0.4)" : "rgba(46, 204, 113, 0.4)"}`,
                    color: allTiersSelected ? "var(--danger)" : "var(--success)",
                    borderRadius: "4px",
                    padding: "2px 8px",
                    fontSize: "9px",
                    fontWeight: 700,
                    cursor: "pointer",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                    transition: "all 0.2s ease",
                  }}
                >
                  {allTiersSelected ? "Deselect All" : "Select All"}
                </button>
              </h4>
              <p style={{ color: "var(--text-secondary)", fontSize: "11px" }}>
                Toggle layers to show or hide different parts of the system architecture.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {[
                  { key: "frontend", label: "Frontend", color: "#FF5733", bgActive: "rgba(255, 87, 51, 0.2)", bgInactive: "rgba(255, 87, 51, 0.03)" },
                  { key: "backend", label: "Backend Services", color: "#2ECC71", bgActive: "rgba(46, 204, 113, 0.2)", bgInactive: "rgba(46, 204, 113, 0.03)" },
                  { key: "security", label: "Security & Auth", color: "#E74C3C", bgActive: "rgba(231, 76, 60, 0.2)", bgInactive: "rgba(231, 76, 60, 0.03)" },
                  { key: "data", label: "Data Layer", color: "#3498DB", bgActive: "rgba(52, 152, 219, 0.2)", bgInactive: "rgba(52, 152, 219, 0.03)" },
                  { key: "networking", label: "Networking & API Gateway", color: "#9B59B6", bgActive: "rgba(155, 89, 182, 0.2)", bgInactive: "rgba(155, 89, 182, 0.03)" },
                  { key: "testing", label: "Testing", color: "#1ABC9C", bgActive: "rgba(26, 188, 156, 0.2)", bgInactive: "rgba(26, 188, 156, 0.03)" },
                  { key: "observability", label: "Observability", color: "#F1C40F", bgActive: "rgba(241, 196, 15, 0.2)", bgInactive: "rgba(241, 196, 15, 0.03)" },
                  { key: "cicd", label: "CI/CD & Cloud Build", color: "#E67E22", bgActive: "rgba(230, 126, 34, 0.2)", bgInactive: "rgba(230, 126, 34, 0.03)" },
                  { key: "deployment", label: "Deployment", color: "#27AE60", bgActive: "rgba(39, 174, 96, 0.2)", bgInactive: "rgba(39, 174, 96, 0.03)" },
                  { key: "infrastructure", label: "Infrastructure", color: "#7B61FF", bgActive: "rgba(123, 97, 255, 0.2)", bgInactive: "rgba(123, 97, 255, 0.03)" },
                  { key: "notifications", label: "Notifications & Integrations", color: "#FF33F6", bgActive: "rgba(255, 51, 246, 0.2)", bgInactive: "rgba(255, 51, 246, 0.03)" },
                  { key: "documentation", label: "Documentation & Project Config", color: "#95A5A6", bgActive: "rgba(149, 165, 166, 0.2)", bgInactive: "rgba(149, 165, 166, 0.03)" }
                ].map(tier => {
                  const isActive = selectedTiers.includes(tier.key);
                  const count = getTierCount(tier.key);
                  return (
                    <div 
                      key={tier.key} 
                      style={{ 
                        display: "flex", 
                        alignItems: "center", 
                        gap: "6px", 
                        width: "100%" 
                      }}
                    >
                      <button
                        onClick={() => toggleTier(tier.key)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          background: isActive ? tier.bgActive : tier.bgInactive,
                          border: `1px solid ${isActive ? tier.color : "var(--border-default)"}`,
                          color: isActive ? "#ffffff" : "var(--text-secondary)",
                          padding: "6px 12px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: 600,
                          cursor: "pointer",
                          transition: "all 0.2s ease",
                          boxShadow: isActive ? `0 0 8px ${tier.color}44` : "none",
                          flex: 1,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: tier.color }}></span>
                          <span>{tier.label}</span>
                        </div>
                        <span
                          style={{
                            background: "rgba(0, 0, 0, 0.3)",
                            padding: "1px 6px",
                            borderRadius: "10px",
                            fontSize: "9px",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {count}
                        </span>
                      </button>
                      
                      {isActive && (
                        <button
                          className="btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            exportGIFForTier(tier.key);
                          }}
                          style={{
                            padding: "6px 10px",
                            fontSize: "10px",
                            height: "29px",
                            background: "rgba(56, 139, 253, 0.1)",
                            border: "1px solid rgba(56, 139, 253, 0.2)",
                            color: "var(--accent)",
                            borderRadius: "6px",
                            cursor: "pointer",
                          }}
                          title={`Export ${tier.label} Layer GIF`}
                        >
                          Export
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Configuration & Keys Settings Card */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h4 style={{ fontSize: "12px", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px" }}>
              <Settings size={13} style={{ color: "var(--accent)" }} />
              <span>Configuration &amp; Keys</span>
            </h4>
            <p style={{ color: "var(--text-secondary)", fontSize: "11px" }}>
              Choose between regular rules analysis or LLM-powered True Agentic Mode.
            </p>
            
            {/* Mode selection buttons */}
            <div style={{ display: "flex", gap: "6px", width: "100%" }}>
              <button
                onClick={() => {
                  setDrawsysMode("regular");
                  triggerWorkspaceScan("regular");
                }}
                className={`btn ${drawsysMode === "regular" ? "btn-primary" : ""}`}
                style={{ flex: 1, padding: "6px", fontSize: "11px", fontWeight: 600 }}
              >
                Regular
              </button>
              <button
                onClick={() => setDrawsysMode("agentic")}
                className={`btn ${drawsysMode === "agentic" ? "btn-primary" : ""}`}
                style={{
                  flex: 1,
                  padding: "6px",
                  fontSize: "11px",
                  fontWeight: 600,
                  boxShadow: drawsysMode === "agentic" ? "0 0 10px rgba(123, 97, 255, 0.4)" : "none"
                }}
              >
                <Sparkles size={11} style={{ marginRight: "3px", display: "inline-block", verticalAlign: "middle" }} />
                Agentic
              </button>
            </div>

            {/* API Keys inputs */}
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "4px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                <label style={{ fontSize: "10px", color: "var(--text-secondary)", fontWeight: 600 }}>Gemini API Key</label>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="password"
                    placeholder="AIzaSy..."
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    style={{
                      flex: 1,
                      background: "var(--bg-primary)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "4px",
                      padding: "4px 8px",
                      fontSize: "11px",
                      color: "var(--text-primary)",
                      outline: "none",
                      minWidth: 0,
                    }}
                  />
                  <button
                    onClick={() => {
                      setDrawsysMode("agentic");
                      triggerWorkspaceScan("agentic");
                    }}
                    className="btn btn-primary"
                    style={{
                      padding: "4px 10px",
                      fontSize: "11px",
                      background: "var(--accent-primary, #7b61ff)",
                      border: "none",
                      borderRadius: "4px",
                      color: "white",
                      display: "flex",
                      alignItems: "center",
                      gap: "3px",
                      cursor: "pointer"
                    }}
                    title="Switch to Agentic mode and trigger scan"
                  >
                    <Play size={10} fill="currentColor" />
                    Run
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                <label style={{ fontSize: "10px", color: "var(--text-secondary)", fontWeight: 600 }}>Claude API Key</label>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="password"
                    placeholder="sk-ant-..."
                    value={anthropicKey}
                    onChange={(e) => setAnthropicKey(e.target.value)}
                    style={{
                      flex: 1,
                      background: "var(--bg-primary)",
                      border: "1px solid var(--border-default)",
                      borderRadius: "4px",
                      padding: "4px 8px",
                      fontSize: "11px",
                      color: "var(--text-primary)",
                      outline: "none",
                      minWidth: 0,
                    }}
                  />
                  <button
                    onClick={() => {
                      setDrawsysMode("agentic");
                      triggerWorkspaceScan("agentic");
                    }}
                    className="btn btn-primary"
                    style={{
                      padding: "4px 10px",
                      fontSize: "11px",
                      background: "var(--accent-primary, #7b61ff)",
                      border: "none",
                      borderRadius: "4px",
                      color: "white",
                      display: "flex",
                      alignItems: "center",
                      gap: "3px",
                      cursor: "pointer"
                    }}
                    title="Switch to Agentic mode and trigger scan"
                  >
                    <Play size={10} fill="currentColor" />
                    Run
                  </button>
                </div>
              </div>
            </div>

            {/* Helper warning if in Agentic Mode but keys are missing */}
            {drawsysMode === "agentic" && !geminiKey && !anthropicKey && (
              <div style={{
                fontSize: "10px",
                color: "var(--warning)",
                background: "rgba(210, 153, 34, 0.1)",
                border: "1px solid rgba(210, 153, 34, 0.2)",
                padding: "6px",
                borderRadius: "4px",
                marginTop: "4px"
              }}>
                ⚠️ Enter a Gemini or Claude API key to execute LLM agent analysis. Falls back to static rules otherwise.
              </div>
            )}

            {/* Analysis Error Alert */}
            {analysisError && (
              <div style={{
                fontSize: "10px",
                color: "var(--danger)",
                background: "rgba(248, 81, 73, 0.1)",
                border: "1px solid rgba(248, 81, 73, 0.2)",
                padding: "8px",
                borderRadius: "4px",
                marginTop: "6px",
                textAlign: "left"
              }}>
                <div style={{ fontWeight: 600, marginBottom: "2px", display: "flex", alignItems: "center", gap: "4px" }}>
                  <AlertTriangle size={12} />
                  <span>Scan Failure</span>
                </div>
                <div>{analysisError}</div>
              </div>
            )}
          </div>

          {/* Guided Tour Controller */}
          {diagram && (
            <div className="card" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <h4 style={{ fontSize: "12px", color: "var(--text-primary)" }}>Architecture Walkthrough</h4>
              <p style={{ color: "var(--text-secondary)", fontSize: "11px" }}>
                Auto-generate a step-by-step sequential guided tour through this system layout.
              </p>
              <button 
                className="btn btn-primary" 
                onClick={startTour} 
                style={{ background: "var(--success)", borderColor: "var(--success)" }}
              >
                <span>🚀 Start Guided Tour</span>
              </button>
            </div>
          )}

          {/* Git Diff modified files notice */}
          {diagram && (diagram.metadata as any).modifiedFiles && (diagram.metadata as any).modifiedFiles.length > 0 && (
            <div className="card" style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--warning)", background: "rgba(210, 153, 34, 0.05)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--warning)", fontWeight: 600, fontSize: "12px" }}>
                <span>⚠️ Local Git Changes Detected</span>
              </div>
              <p style={{ color: "var(--text-secondary)", fontSize: "11px" }}>
                There are <strong>{(diagram.metadata as any).modifiedFiles.length} modified file(s)</strong> with uncommitted changes. Mapped nodes are highlighted on the canvas.
              </p>
              <div style={{ maxHeight: "80px", overflowY: "auto", fontSize: "10px", fontFamily: "var(--font-mono)", background: "var(--bg-primary)", padding: "4px", borderRadius: "3px", border: "1px solid var(--border-default)" }}>
                {(diagram.metadata as any).modifiedFiles.map((file: string, idx: number) => (
                  <div key={idx} style={{ color: "var(--warning)", whiteSpace: "nowrap" }}>• {file}</div>
                ))}
              </div>
            </div>
          )}

          {/* Load Demos Section (Dev only) */}
          {(import.meta as any).env.DEV && (
            <div className="card" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <h4 style={{ fontSize: "12px", color: "var(--text-primary)" }}>Load Demo Datasets</h4>
              <p style={{ color: "var(--text-secondary)", fontSize: "11px" }}>
                Explore the system layout engine and multi-agent warnings with pre-configured workspaces.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <button className="btn btn-primary" onClick={() => loadDemo("aws-prod")} disabled={isAnalyzing}>
                  <Sparkles size={13} />
                  {isAnalyzing ? "Loading..." : "Load AWS Prod Stack"}
                </button>
                <button className="btn btn-primary" onClick={() => loadDemo("sample-dag")} disabled={isAnalyzing} style={{ background: "#0077b6", borderColor: "#0077b6" }}>
                  <Sparkles size={13} />
                  {isAnalyzing ? "Loading..." : "Load Sample DAG"}
                </button>
              </div>
            </div>
          )}

          {/* Interactive File Upload Area */}
          <div
            className="card"
            style={{
              borderStyle: "dashed",
              borderColor: "var(--border-emphasis)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "24px 16px",
              textAlign: "center",
              gap: "8px",
              cursor: "pointer",
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={24} style={{ color: "var(--accent)" }} />
            <div>
              <p style={{ fontWeight: 600, fontSize: "12px" }}>Upload IaC Files</p>
              <p style={{ color: "var(--text-secondary)", fontSize: "11px", marginTop: "4px" }}>
                Drag and drop folders or <code>.tf</code> configuration files.
              </p>
            </div>
            <input
              type="file"
              ref={fileInputRef}
              multiple
              accept=".tf,.yaml,.yml"
              style={{ display: "none" }}
              onChange={(e) => handleFiles(e.target.files)}
            />
            <button className="btn" style={{ marginTop: "6px", width: "100%" }} onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}>
              Select Files
            </button>
          </div>

        </aside>

        {/* Dynamic Canvas Container */}
        <main
          className="canvas-container"
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
        >
          {isAnalyzing && drawsysMode === "agentic" && (
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: "rgba(13, 17, 23, 0.75)",
                backdropFilter: "blur(4px)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 30,
                color: "var(--text-primary)",
              }}
            >
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  border: "3px solid rgba(123, 97, 255, 0.2)",
                  borderTopColor: "var(--accent-primary, #7b61ff)",
                  borderRadius: "50%",
                  animation: "spin 1s linear infinite",
                  marginBottom: "16px",
                }}
              />
              <style>{`
                @keyframes spin {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
                }
              `}</style>
              <div style={{ fontWeight: 600, fontSize: "14px", display: "flex", alignItems: "center", gap: "6px" }}>
                <Sparkles size={16} className="pulse" />
                <span>Running Agentic Analysis...</span>
              </div>
              <div style={{ fontSize: "11px", color: "var(--text-secondary)", marginTop: "6px" }}>
                This may take a few seconds as the AI specialists review your code architecture.
              </div>
            </div>
          )}

          {/* Guided Tour Floating Controller Card */}
          {tourStepIndex !== null && tourSteps[tourStepIndex] && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="glass-panel"
              style={{
                position: "absolute",
                bottom: "80px",
                left: "50%",
                transform: "translateX(-50%)",
                width: "480px",
                padding: "16px",
                borderRadius: "8px",
                boxShadow: "0 8px 32px rgba(0, 0, 0, 0.6)",
                zIndex: 20,
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--accent)", textTransform: "uppercase", letterSpacing: "1px" }}>
                  System Walkthrough — Step {tourStepIndex + 1} of {tourSteps.length}
                </span>
                <button 
                  onClick={exitTour}
                  style={{
                    background: "rgba(248, 81, 73, 0.15)",
                    border: "1px solid var(--danger)",
                    color: "var(--danger)",
                    borderRadius: "4px",
                    padding: "2px 8px",
                    fontSize: "10px",
                    cursor: "pointer",
                  }}
                >
                  Exit Tour
                </button>
              </div>
              <div>
                <h3 style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-primary)", margin: "4px 0" }}>
                  {tourSteps[tourStepIndex].label}
                </h3>
                <span style={{ fontSize: "10px", color: "var(--text-secondary)", background: "var(--bg-primary)", padding: "2px 6px", borderRadius: "3px", fontFamily: "var(--font-mono)" }}>
                  {tourSteps[tourStepIndex].sublabel}
                </span>
              </div>
              <p style={{ fontSize: "12px", color: "var(--text-secondary)", lineHeight: "1.4", margin: "4px 0" }}>
                {tourSteps[tourStepIndex].description}
              </p>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "8px" }}>
                <button 
                  className="btn" 
                  disabled={tourStepIndex === 0} 
                  onClick={prevTourStep}
                  style={{ opacity: tourStepIndex === 0 ? 0.3 : 1 }}
                >
                  ← Back
                </button>
                <button 
                  className="btn btn-primary" 
                  disabled={tourStepIndex === tourSteps.length - 1} 
                  onClick={nextTourStep}
                  style={{ opacity: tourStepIndex === tourSteps.length - 1 ? 0.3 : 1 }}
                >
                  Next →
                </button>
              </div>
            </div>
          )}

          {/* Empty state when all tiers are deselected */}
          {diagram && diagram.nodes.length > 0 && filteredNodes.length === 0 && (
            <div
              style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                transform: "translate(-50%, -50%)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "12px",
                color: "var(--text-secondary)",
                textAlign: "center",
                zIndex: 5,
              }}
            >
              <Layers size={48} style={{ opacity: 0.2, color: "var(--accent)" }} />
              <div style={{ fontSize: "16px", fontWeight: 600, color: "var(--text-primary)" }}>
                No Layers Selected
              </div>
              <div style={{ fontSize: "12px", maxWidth: "280px", lineHeight: 1.5 }}>
                All view layers are currently hidden. Click <strong>"Select All"</strong> or toggle individual layers in the Filter Views panel to display architecture components.
              </div>
              <button
                className="btn btn-primary"
                onClick={toggleAllTiers}
                style={{ marginTop: "8px" }}
              >
                <Layers size={14} />
                Show All Layers
              </button>
            </div>
          )}

          {diagram && diagram.nodes.length > 0 ? (
            <svg
              width="100%"
              height="100%"
              style={{ cursor: isPanning ? "grabbing" : "default", pointerEvents: "all" }}
              onMouseDown={handleCanvasMouseDown}
            >
              <defs>
                <pattern
                  id="dot-grid"
                  x="0"
                  y="0"
                  width="24"
                  height="24"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="2" cy="2" r="1.2" fill="rgba(255, 255, 255, 0.07)" />
                </pattern>
              </defs>
              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {/* Infinite Canvas Dot-Grid Background */}
                <rect
                  x="-10000"
                  y="-10000"
                  width="20000"
                  height="20000"
                  fill="url(#dot-grid)"
                  style={{ pointerEvents: "all" }}
                />

                {/* Swimlane groups */}
                {filteredGroups.map((group) => {
                  // Find bounding coordinates of nodes in group
                  const groupNodes = layoutNodes.filter((n) => group.nodes.includes(n.id));
                  if (groupNodes.length === 0) return null;

                  const xs = groupNodes.map((n) => n.x);
                  const ys = groupNodes.map((n) => n.y);
                  const minX = Math.min(...xs) - 45;
                  const maxX = Math.max(...xs) + 325;
                  const minY = Math.min(...ys) - 45;
                  const maxY = Math.max(...ys) + 109;

                  return (
                    <g 
                      key={group.id}
                      onMouseDown={(e) => handleGroupMouseDown(e, group.id)}
                      style={{ cursor: "move" }}
                    >
                      <rect
                        x={minX}
                        y={minY}
                        width={maxX - minX}
                        height={maxY - minY}
                        fill={group.color}
                        fillOpacity={0.03}
                        stroke={group.color}
                        strokeDasharray="6,4"
                        strokeWidth={1.5}
                        rx={8}
                        opacity={0.7}
                        style={{ transition: "fill-opacity 0.2s" }}
                      />
                      <foreignObject x={minX + 12} y={minY + 12} width={400} height={24} style={{ pointerEvents: "none" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", color: group.color, fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", userSelect: "none" }}>
                          {getToolLogo(group.agentId || "")}
                          <span>{group.label}</span>
                          <span style={{ fontSize: "9px", opacity: 0.5, textTransform: "lowercase", marginLeft: "4px" }}>(drag group)</span>
                        </div>
                      </foreignObject>
                    </g>
                  );
                })}

                {/* Edges Routing */}
                {filteredEdges.map((edge, index) => {
                  const sourceNode = layoutNodes.find((n) => n.id === edge.from);
                  const targetNode = layoutNodes.find((n) => n.id === edge.to);
                  if (!sourceNode || !targetNode) return null;

                  // Source node output socket: right side middle
                  const sx = sourceNode.x + 280;
                  const sy = sourceNode.y + 32;

                  // Target node input socket: left side middle
                  const tx = targetNode.x;
                  const ty = targetNode.y + 32;

                  const edgeStyle = getEdgeStyle(edge);

                  return (
                    <g key={`edge-${index}`} style={{ opacity: edgeStyle.opacity, transition: "opacity 0.2s" }}>
                      <path
                        d={getOrthogonalPath(sx, sy, tx, ty)}
                        fill="none"
                        stroke={edgeStyle.stroke}
                        strokeWidth={edgeStyle.width}
                        className={`connection-line ${edgeStyle.className}`}
                        style={{ transition: "stroke 0.2s, stroke-width 0.2s" }}
                      />
                      {/* Edge Label */}
                      {edge.label && (
                        <g>
                          <rect
                            x={(sx + tx) / 2 - 25}
                            y={(sy + ty) / 2 - 8}
                            width={50}
                            height={16}
                            fill="var(--bg-primary)"
                            rx={3}
                          />
                          <text
                            x={(sx + tx) / 2}
                            y={(sy + ty) / 2 + 3}
                            textAnchor="middle"
                            fill={selectedNodeId && (edge.from === selectedNodeId || edge.to === selectedNodeId) ? "var(--text-primary)" : "var(--text-secondary)"}
                            fontSize="9px"
                            fontFamily="var(--font-mono)"
                          >
                            {edge.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Nodes rendering */}
                {layoutNodes.map((node) => {
                  const nodeStyle = getNodeStyle(node);
                  const isSelected = node.id === selectedNodeId;

                  // For rounded pills on data nodes:
                  const isDataNode = ["airflow", "dbt", "spark", "glue", "flink"].includes(node.id.split("-")[0]);
                  const rx = isDataNode ? 32 : 6;

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
                      style={{ cursor: "grab", opacity: nodeStyle.opacity }}
                    >
                      {/* Pulsing Modified Glow Outline */}
                      {isNodeModified(node) && (
                        <rect
                          width={284}
                          height={68}
                          x={-2}
                          y={-2}
                          rx={rx + 2}
                          fill="none"
                          stroke="var(--warning)"
                          strokeWidth={2}
                          className="node-modified-glow"
                          pointerEvents="none"
                        />
                      )}
 
                      <rect
                        width={280}
                        height={64}
                        rx={rx}
                        fill={nodeStyle.bg}
                        stroke={nodeStyle.border}
                        strokeWidth={nodeStyle.strokeWidth}
                        className={nodeStyle.isTourActive ? "node-tour-glow" : ""}
                        filter={
                          isSelected ? "drop-shadow(0 0 6px rgba(123, 97, 255, 0.4))" : "none"
                        }
                      />
                      {/* Category Icon using Lucide */}
                      <foreignObject x={12} y={20} width={24} height={24}>
                        <div style={{ color: nodeStyle.text, display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%" }}>
                          {React.createElement(CATEGORY_ICONS[node.category] || HelpCircle, { size: 18 })}
                        </div>
                      </foreignObject>
                      {/* Tool Logo Badge */}
                      <foreignObject x={254} y={8} width={18} height={18}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%" }}>
                          {getToolLogo(node.agentId)}
                        </div>
                      </foreignObject>
                      {/* Node labels */}
                      <text
                        x={42}
                        y={26}
                        fill="var(--text-primary)"
                        fontSize="12px"
                        fontWeight={600}
                        fontFamily="var(--font-mono)"
                      >
                        {node.label.length > 30 ? `${node.label.slice(0, 28)}...` : node.label}
                      </text>
                      <text x={42} y={44} fill="var(--text-secondary)" fontSize="10px">
                        {node.sublabel.length > 36
                          ? `${node.sublabel.slice(0, 34)}...`
                          : node.sublabel}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                color: "var(--text-secondary)",
                padding: "24px",
                textAlign: "center",
              }}
            >
              {diagram ? (
                <>
                  <div style={{ fontSize: "36px", color: "var(--warning)", marginBottom: "12px" }}>⚠️</div>
                  <h3 style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: "15px" }}>
                    {diagram.title || "No Supported Components Found"}
                  </h3>
                  <p style={{ maxWidth: "360px", fontSize: "12px", marginTop: "6px", lineHeight: "1.5" }}>
                    We scanned the workspace but didn't detect any configuration files for Terraform, Kubernetes, Docker, Airflow, or supported web frameworks.
                  </p>
                  {diagram.metadata?.sourceFiles && diagram.metadata.sourceFiles.length > 0 && (
                    <div style={{ marginTop: "16px", maxWidth: "400px", textAlign: "left", background: "var(--bg-secondary)", border: "1px solid var(--border-default)", borderRadius: "6px", padding: "10px" }}>
                      <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--text-primary)", display: "block", marginBottom: "4px" }}>
                        Scanned Files ({diagram.metadata.sourceFiles.length}):
                      </span>
                      <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "10px", color: "var(--text-secondary)", maxHeight: "120px", overflowY: "auto", fontFamily: "var(--font-mono)" }}>
                        {diagram.metadata.sourceFiles.map((file: string, idx: number) => (
                          <li key={idx} style={{ marginBottom: "2px" }}>{file}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div
                    style={{
                      fontSize: "36px",
                      color: "var(--accent)",
                      marginBottom: "12px",
                      animation: "float-pulse 4s ease-in-out infinite",
                    }}
                  >
                    ⬡
                  </div>
                  <h3 style={{ color: "var(--text-primary)", fontWeight: 600, fontSize: "15px" }}>
                    No active session loaded
                  </h3>
                  <p style={{ maxWidth: "280px", fontSize: "12px", marginTop: "6px" }}>
                    Load the demo architecture stack or drag and drop local configuration files to begin.
                  </p>
                </>
              )}
            </div>
          )}

          {/* Floating Canvas Controls */}
          {diagram && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                bottom: "16px",
                right: "16px",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                zIndex: 10,
              }}
            >
              <span style={{
                fontSize: "10px",
                fontWeight: 600,
                color: "var(--text-secondary)",
                background: "rgba(13, 17, 23, 0.85)",
                padding: "4px 8px",
                borderRadius: "4px",
                border: "1px solid var(--border-default)",
                fontFamily: "var(--font-mono)",
                minWidth: "40px",
                textAlign: "center",
              }}>{Math.round(zoom * 100)}%</span>
              <button className="btn" style={{ padding: "6px" }} onClick={() => handleZoom(1.2)} title="Zoom In">
                <ZoomIn size={14} />
              </button>
              <button className="btn" style={{ padding: "6px" }} onClick={() => handleZoom(0.8)} title="Zoom Out">
                <ZoomOut size={14} />
              </button>
              <button className="btn" style={{ padding: "6px", display: "flex", alignItems: "center", gap: "4px" }} onClick={handleResetZoom} title="Fit to Screen">
                <Maximize2 size={14} />
              </button>
            </div>
          )}

          {/* Floating Canvas Minimap */}
          {diagram && layoutNodes.length > 0 && (() => {
            const xs = layoutNodes.map((n) => n.x);
            const ys = layoutNodes.map((n) => n.y);
            if (xs.length === 0 || ys.length === 0) return null;

            const minX = Math.min(...xs) - 150;
            const maxX = Math.max(...xs) + 330;
            const minY = Math.min(...ys) - 150;
            const maxY = Math.max(...ys) + 250;

            const graphW = maxX - minX;
            const graphH = maxY - minY;

            const mapW = 150;
            const mapH = 100;

            const scaleX = mapW / (graphW || 1);
            const scaleY = mapH / (graphH || 1);
            const scale = Math.min(scaleX, scaleY);

            const offsetX = (mapW - graphW * scale) / 2;
            const offsetY = (mapH - graphH * scale) / 2;

            const containerW = canvasRef.current?.clientWidth || 800;
            const containerH = canvasRef.current?.clientHeight || 600;

            const vpX = ((-pan.x / zoom) - minX) * scale + offsetX;
            const vpY = ((-pan.y / zoom) - minY) * scale + offsetY;
            const vpW = (containerW / zoom) * scale;
            const vpH = (containerH / zoom) * scale;

            return (
              <div
                onMouseDown={handleMinimapMouseDown}
                onMouseMove={handleMinimapMouseMove}
                style={{
                  position: "absolute",
                  bottom: "16px",
                  left: "16px",
                  width: `${mapW}px`,
                  height: `${mapH}px`,
                  background: "rgba(13, 17, 23, 0.85)",
                  border: "1px solid var(--border-emphasis)",
                  borderRadius: "6px",
                  overflow: "hidden",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
                  pointerEvents: "all",
                  cursor: "crosshair",
                  userSelect: "none",
                  zIndex: 10,
                }}
              >
                <svg width="100%" height="100%">
                  {filteredGroups.map((group) => {
                    const groupNodes = layoutNodes.filter((n) => group.nodes.includes(n.id));
                    if (groupNodes.length === 0) return null;
                    const gXs = groupNodes.map((n) => n.x);
                    const gYs = groupNodes.map((n) => n.y);
                    const gMinX = Math.min(...gXs) - 40;
                    const gMaxX = Math.max(...gXs) + 320;
                    const gMinY = Math.min(...gYs) - 40;
                    const gMaxY = Math.max(...gYs) + 104;

                    const gx = (gMinX - minX) * scale + offsetX;
                    const gy = (gMinY - minY) * scale + offsetY;
                    const gw = (gMaxX - gMinX) * scale;
                    const gh = (gMaxY - gMinY) * scale;

                    return (
                      <rect
                        key={`mini-group-${group.id}`}
                        x={gx}
                        y={gy}
                        width={gw}
                        height={gh}
                        fill="none"
                        stroke={group.color}
                        strokeWidth={0.8}
                        opacity={0.4}
                        rx={2}
                      />
                    );
                  })}

                  {layoutNodes.map((node) => {
                    const nx = (node.x - minX) * scale + offsetX;
                    const ny = (node.y - minY) * scale + offsetY;
                    const catColor = CATEGORY_COLORS[node.category] || { border: "#ffffff", bg: "#1e1e1e" };
                    return (
                      <rect
                        key={`mini-node-${node.id}`}
                        x={nx}
                        y={ny}
                        width={280 * scale}
                        height={64 * scale}
                        fill={catColor.bg}
                        stroke={catColor.border}
                        strokeWidth={0.5}
                        rx={1}
                      />
                    );
                  })}

                  <rect
                     x={vpX}
                     y={vpY}
                     width={vpW}
                     height={vpH}
                     fill="rgba(123, 97, 255, 0.08)"
                     stroke="var(--accent)"
                     strokeWidth={1}
                     rx={2}
                  />
                </svg>
              </div>
            );
          })()}

          {isServerOffline && (
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                background: "rgba(13, 17, 23, 0.75)",
                backdropFilter: "blur(4px)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                color: "#ffffff",
                zIndex: 100,
                textAlign: "center",
                padding: "24px",
              }}
            >
              <div style={{ fontSize: "48px", marginBottom: "16px" }}>⚠️</div>
              <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text-primary)" }}>
                Local API Server Offline
              </h2>
              <p style={{ maxWidth: "340px", fontSize: "13px", color: "var(--text-secondary)", marginTop: "8px", lineHeight: "1.5" }}>
                The connection to the local Topos service was lost. You can close this tab, or it will automatically reconnect once you restart the service:
              </p>
              <code style={{ background: "var(--bg-primary)", border: "1px solid var(--border-default)", padding: "6px 12px", borderRadius: "4px", fontSize: "12px", color: "var(--accent)", marginTop: "12px", fontFamily: "var(--font-mono)" }}>
                drawsys serve
              </code>
            </div>
          )}
        </main>

        {/* Right Details / Findings Panel */}
        <aside className="right-panel">
          {selectedNode ? (
            <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
              <div className="panel-header">
                <span>Resource Details</span>
                <button
                  className="btn"
                  style={{ padding: "2px 6px", fontSize: "10px" }}
                  onClick={() => setSelectedNodeId(null)}
                >
                  Close
                </button>
              </div>
              <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ display: "flex", alignItems: "center", justifyContent: "center", color: CATEGORY_COLORS[selectedNode.category]?.text }}>
                    {React.createElement(CATEGORY_ICONS[selectedNode.category] || HelpCircle, { size: 24 })}
                  </span>
                  <div>
                    <h3 style={{ fontSize: "14px", fontWeight: 700 }}>{selectedNode.label}</h3>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "11px", color: "var(--accent)" }}>
                      {selectedNode.sourceRef}
                    </span>
                  </div>
                </div>

                {/* Standard metadata box */}
                <div
                  style={{
                    background: "var(--bg-tertiary)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "4px",
                    padding: "10px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                    <span style={{ color: "var(--text-secondary)" }}>Category</span>
                    <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{selectedNode.category}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--text-secondary)" }}>Provider</span>
                    <span style={{ fontWeight: 600 }}>{getNodeProvider(selectedNode)}</span>
                  </div>
                </div>

                {/* Developer Architecture Insights Panel */}
                {(() => {
                  const rich = getRichNodeDetails(selectedNode);
                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      
                      {/* Description */}
                      <div style={{ fontSize: "12px", color: "var(--text-secondary)", lineHeight: "1.4", background: "rgba(255, 255, 255, 0.02)", padding: "8px", borderRadius: "4px", border: "1px dashed var(--border-default)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "4px", fontWeight: 600, color: "var(--text-primary)", marginBottom: "4px", fontSize: "10px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                          <FileText size={11} style={{ color: "var(--accent)" }} />
                          <span>Component Purpose</span>
                        </div>
                        {rich.description}
                      </div>

                      {/* Framework */}
                      {rich.framework && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ fontSize: "10px", color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.5px" }}>Framework / Runtime</span>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "var(--text-primary)", background: "rgba(63, 185, 80, 0.08)", border: "1px solid rgba(63, 185, 80, 0.25)", padding: "6px 10px", borderRadius: "4px", width: "fit-content", fontWeight: 600 }}>
                            <Cpu size={13} style={{ color: "var(--success)" }} />
                            <span>{rich.framework}</span>
                          </div>
                        </div>
                      )}

                      {/* Design Patterns */}
                      {rich.designPatterns && rich.designPatterns.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ fontSize: "10px", color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.5px" }}>Design Patterns</span>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                            {rich.designPatterns.map((pat: string, i: number) => (
                              <span key={i} style={{ fontSize: "10px", padding: "2px 6px", borderRadius: "4px", background: "rgba(123, 97, 255, 0.12)", border: "1px solid rgba(123, 97, 255, 0.25)", color: "#9e8cfc", fontWeight: 500 }}>
                                {pat}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Databases / State / ORM */}
                      {rich.dbOrms && rich.dbOrms.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ fontSize: "10px", color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.5px" }}>State & Databases</span>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                            {rich.dbOrms.map((db: string, i: number) => (
                              <span key={i} style={{ fontSize: "10px", padding: "2px 6px", borderRadius: "4px", background: "rgba(56, 189, 248, 0.12)", border: "1px solid rgba(56, 189, 248, 0.25)", color: "#38bdf8", fontWeight: 500 }}>
                                {db}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Auth & Security */}
                      {rich.authSecurity && rich.authSecurity.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <span style={{ fontSize: "10px", color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.5px" }}>Security & Auth</span>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                            {rich.authSecurity.map((sec: string, i: number) => (
                              <span key={i} style={{ fontSize: "10px", padding: "2px 6px", borderRadius: "4px", background: "rgba(234, 179, 8, 0.12)", border: "1px solid rgba(234, 179, 8, 0.25)", color: "#f5c71a", fontWeight: 500 }}>
                                {sec}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Warnings linked to this node */}
                <div>
                  <h4 style={{ fontSize: "11px", textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: "6px" }}>
                    Associated Findings
                  </h4>
                  {diagram?.warnings.filter((w) => w.nodeIds.includes(selectedNode.id)).length === 0 ? (
                    <div style={{ color: "var(--success)", fontSize: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--success)" }}></span>
                      No security issues detected.
                    </div>
                  ) : (
                    diagram?.warnings
                      .filter((w) => w.nodeIds.includes(selectedNode.id))
                      .map((w, idx) => (
                        <div
                          key={idx}
                          style={{
                            borderLeft: "2px solid var(--danger)",
                            background: "rgba(248, 81, 73, 0.05)",
                            padding: "8px",
                            borderRadius: "0 4px 4px 0",
                            fontSize: "11px",
                          }}
                        >
                          <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{w.title}</div>
                          <div style={{ color: "var(--text-secondary)", marginTop: "2px" }}>{w.detail}</div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
              {/* Tabs selector */}
              <div
                style={{
                  display: "flex",
                  borderBottom: "1px solid var(--border-default)",
                  background: "var(--bg-tertiary)",
                }}
              >
                <button
                  style={{
                    flex: 1,
                    height: "40px",
                    background: activeTab === "warnings" ? "var(--bg-secondary)" : "transparent",
                    color: activeTab === "warnings" ? "var(--text-primary)" : "var(--text-secondary)",
                    border: "none",
                    fontWeight: 600,
                    cursor: "pointer",
                    fontSize: "11px",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                  }}
                  onClick={() => setActiveTab("warnings")}
                >
                  <AlertTriangle size={12} />
                  Warnings
                </button>
                <button
                  style={{
                    flex: 1,
                    height: "40px",
                    background: activeTab === "suggestions" ? "var(--bg-secondary)" : "transparent",
                    color: activeTab === "suggestions" ? "var(--text-primary)" : "var(--text-secondary)",
                    border: "none",
                    fontWeight: 600,
                    cursor: "pointer",
                    fontSize: "11px",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                  }}
                  onClick={() => setActiveTab("suggestions")}
                >
                  <Lightbulb size={12} />
                  Suggestions
                </button>
              </div>

               {/* Tab Content */}
              <div style={{ flex: 1, overflowY: "auto", padding: "8px" }}>
                {activeTab === "warnings" ? (
                  <>
                    {diagram?.metadata?.agenticWarnings && diagram.metadata.agenticWarnings.length > 0 && (
                      <div style={{
                        margin: "6px",
                        padding: "8px",
                        background: "rgba(210, 153, 34, 0.1)",
                        border: "1px solid rgba(210, 153, 34, 0.3)",
                        borderRadius: "6px",
                        fontSize: "11px",
                        color: "var(--warning)",
                        marginBottom: "10px"
                      }}>
                        <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: "4px", marginBottom: "3px" }}>
                          <AlertTriangle size={12} />
                          <span>Agentic Warning</span>
                        </div>
                        {diagram.metadata.agenticWarnings.map((warn, i) => (
                          <div key={i} style={{ marginTop: "2px" }}>• {warn}</div>
                        ))}
                      </div>
                    )}
                    {filteredWarnings && filteredWarnings.length > 0 ? (
                      filteredWarnings.map((w, idx) => {
                        const warningId = `${w.ruleId}-${w.sourceRef}-${idx}`;
                        const isExpanded = expandedWarningId === warningId;

                        return (
                          <div
                            key={idx}
                            className="card"
                            onClick={() => setExpandedWarningId(isExpanded ? null : warningId)}
                            style={{
                              margin: "6px 0",
                              cursor: "pointer",
                              transition: "all 0.2s ease",
                              borderLeft: `3px solid ${
                                w.severity === "critical" || w.severity === "high"
                                  ? "var(--danger)"
                                  : w.severity === "medium"
                                  ? "var(--warning)"
                                  : "var(--info)"
                              }`,
                              boxShadow: isExpanded ? "0 4px 12px rgba(0,0,0,0.15)" : "none",
                              borderColor: isExpanded ? "var(--accent)" : "var(--border-default)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span
                                style={{
                                  fontSize: "9px",
                                  fontFamily: "var(--font-mono)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                {w.ruleId}
                              </span>
                              <span
                                style={{
                                  fontSize: "10px",
                                  fontWeight: 700,
                                  textTransform: "uppercase",
                                  color:
                                    w.severity === "critical" || w.severity === "high"
                                      ? "var(--danger)"
                                      : w.severity === "medium"
                                      ? "var(--warning)"
                                      : "var(--info)",
                                }}
                              >
                                {w.severity}
                              </span>
                            </div>
                            <h4 style={{ fontSize: "12px", fontWeight: 600, marginTop: "4px" }}>{w.title}</h4>
                            <p style={{ color: "var(--text-secondary)", fontSize: "11px", marginTop: "4px" }}>
                              {w.detail}
                            </p>

                            {/* Expanded Diff and Action Area */}
                            {isExpanded && (
                              <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }} onClick={(e) => e.stopPropagation()}>
                                {w.fixDiff && (
                                  <>
                                    <div style={{ fontSize: "10px", fontWeight: 600, color: "var(--text-primary)" }}>Suggested Fix Diff:</div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "10px", fontFamily: "var(--font-mono)" }}>
                                      <div style={{ background: "rgba(248, 81, 73, 0.08)", border: "1px solid rgba(248, 81, 73, 0.2)", borderRadius: "4px", padding: "6px" }}>
                                        <div style={{ color: "var(--danger)", fontWeight: "bold", marginBottom: "2px" }}>- Original:</div>
                                        <div style={{ whiteSpace: "pre-wrap", overflowX: "auto" }}>{w.fixDiff.before}</div>
                                      </div>
                                      <div style={{ background: "rgba(63, 185, 80, 0.08)", border: "1px solid rgba(63, 185, 80, 0.2)", borderRadius: "4px", padding: "6px" }}>
                                        <div style={{ color: "var(--success)", fontWeight: "bold", marginBottom: "2px" }}>+ Proposed:</div>
                                        <div style={{ whiteSpace: "pre-wrap", overflowX: "auto" }}>{w.fixDiff.after}</div>
                                      </div>
                                    </div>
                                    <button
                                      className="btn btn-primary"
                                      style={{ width: "100%", padding: "4px 8px", fontSize: "11px" }}
                                      onClick={() => handleApplyFix(w)}
                                    >
                                      Apply Security Fix
                                    </button>
                                  </>
                                )}
                              </div>
                            )}

                            {w.sourceRef && (
                              <div
                                style={{
                                  fontFamily: "var(--font-mono)",
                                  fontSize: "10px",
                                  color: "var(--accent)",
                                  marginTop: "8px",
                                  background: "var(--bg-primary)",
                                  padding: "4px 6px",
                                  borderRadius: "3px",
                                }}
                              >
                                {w.sourceRef}
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div style={{ padding: "24px", textAlign: "center", color: "var(--text-secondary)" }}>
                        No warnings detected.
                      </div>
                    )}
                  </>
                ) : diagram?.suggestions && diagram.suggestions.length > 0 ? (
                  diagram.suggestions.map((s, idx) => (
                    <div key={idx} className="card" style={{ margin: "6px 0" }}>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <span style={{ fontSize: "16px" }}>{s.icon}</span>
                        <div>
                          <h4 style={{ fontSize: "12px", fontWeight: 600 }}>{s.title}</h4>
                          <p style={{ color: "var(--text-secondary)", fontSize: "11px", marginTop: "2px" }}>
                            {s.detail}
                          </p>
                          <span
                            style={{
                              fontSize: "9px",
                              textTransform: "uppercase",
                              background: "var(--bg-primary)",
                              padding: "2px 6px",
                              borderRadius: "10px",
                              color: "var(--text-secondary)",
                              display: "inline-block",
                              marginTop: "6px",
                            }}
                          >
                            {s.category}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ padding: "24px", textAlign: "center", color: "var(--text-secondary)" }}>
                    No optimization suggestions.
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
