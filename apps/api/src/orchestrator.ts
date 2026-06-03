import { AgentFile, AgentInput, Severity } from "@viewsys/shared";

export interface OrchestrationPlan {
  routes: {
    agentId: string;
    format: string;
    files: AgentFile[];
  }[];
}

/**
 * Orchestrates incoming uploaded files and routes them to appropriate specialist agents.
 */
export function orchestrate(
  files: { filename: string; content: string; format?: string }[],
  options: { minSeverity?: Severity; maxNodes?: number; includeOptimizations?: boolean } = {}
): OrchestrationPlan {
  const plan: OrchestrationPlan = { routes: [] };
  const tfFiles: AgentFile[] = [];
  const k8sFiles: AgentFile[] = [];
  const dockerFiles: AgentFile[] = [];
  const cfnFiles: AgentFile[] = [];
  const pulumiFiles: AgentFile[] = [];
  const cdkFiles: AgentFile[] = [];
  const ansibleFiles: AgentFile[] = [];
  const helmFiles: AgentFile[] = [];
  const airflowFiles: AgentFile[] = [];
  const dbtFiles: AgentFile[] = [];
  const sparkFiles: AgentFile[] = [];
  const glueFiles: AgentFile[] = [];
  const flinkFiles: AgentFile[] = [];
  const laravelFiles: AgentFile[] = [];
  const expressFiles: AgentFile[] = [];
  const djangoFiles: AgentFile[] = [];
  const springbootFiles: AgentFile[] = [];
  const nestjsFiles: AgentFile[] = [];
  const railsFiles: AgentFile[] = [];
  const frontendFiles: AgentFile[] = [];
  const cicdFiles: AgentFile[] = [];
  const testingFiles: AgentFile[] = [];
  const observabilityFiles: AgentFile[] = [];
  const integrationsFiles: AgentFile[] = [];
  const documentationFiles: AgentFile[] = [];

  for (const file of files) {
    let format = file.format || "auto";

    if (format === "auto") {
      const ext = file.filename.split(".").pop()?.toLowerCase();
      
      // Check custom patterns first
      if (file.filename.includes(".github/workflows") || file.filename.includes("Jenkinsfile") || file.filename.includes(".gitlab-ci.yml")) {
        format = "cicd";
      } else if (file.filename.includes(".test.") || file.filename.includes(".spec.") || file.filename.includes("tests/") || file.filename.includes("test/")) {
        format = "testing";
      } else if (file.filename.includes("logger") || file.filename.includes("logback.xml") || file.filename.includes("log4j")) {
        format = "observability";
      } else if (file.content.includes("stripe") || file.content.includes("twilio") || file.content.includes("sendgrid") || file.content.includes("slack")) {
        format = "integrations";
      } else if (file.filename.includes("swagger") || file.filename.includes("openapi") || file.filename.includes("README.md")) {
        format = "documentation";
      } else if (file.filename.includes("App.tsx") || file.filename.includes("App.jsx") || file.filename.includes("index.html") || file.content.includes("React") || file.content.includes("ReactDOM")) {
        format = "frontend";
      } else if (file.filename === "composer.json") {
        format = "laravel";
      } else if (file.filename === "Gemfile") {
        format = "rails";
      } else if (file.filename === "package.json") {
        if (file.content.includes("@nestjs/")) {
          format = "nestjs";
        } else if (file.content.includes("express") || file.content.includes("koa") || file.content.includes("fastify") || file.content.includes("hapi")) {
          format = "express";
        } else if (
          file.content.includes("react") ||
          file.content.includes("next") ||
          file.content.includes("vue") ||
          file.content.includes("angular") ||
          file.content.includes("svelte") ||
          file.content.includes("solid-js") ||
          file.content.includes("vite") ||
          file.content.includes("webpack")
        ) {
          format = "frontend";
        } else {
          format = "unknown";
        }
      } else if (file.filename === "requirements.txt" || file.filename === "pyproject.toml" || file.filename === "Pipfile") {
        if (file.content.includes("django") || file.content.includes("Django")) {
          format = "django";
        } else if (
          file.content.includes("flask") ||
          file.content.includes("Flask") ||
          file.content.includes("fastapi") ||
          file.content.includes("FastAPI")
        ) {
          format = "django";
        } else {
          format = "unknown";
        }
      } else if (file.filename === "pom.xml" || file.filename === "build.gradle") {
        format = "springboot";
      } else if (ext === "tf" || ext === "tfvars") {
        format = "terraform";
      } else if (ext === "yaml" || ext === "yml") {
        // Detect basic signature
        if (file.content.includes("apiVersion:") && file.content.includes("kind:")) {
          format = "kubernetes";
        } else if (file.content.includes("AWSTemplateFormatVersion") || file.content.includes("Resources:")) {
          format = "cloudformation";
        } else if (file.content.includes("services:") && (file.content.includes("version:") || file.content.includes("compose"))) {
          format = "docker";
        } else if (file.filename.includes("values.yaml") || file.filename.includes("values.yml") || file.content.includes("{{ .Values") || file.content.includes("Chart.yaml")) {
          format = "helm";
        } else if (file.filename.includes("dbt_project") || file.filename.includes("profiles.yml")) {
          format = "dbt";
        } else if (file.content.includes("hosts:") || file.content.includes("tasks:") || file.content.includes("become:")) {
          format = "ansible";
        } else {
          format = "unknown";
        }
      } else if (ext === "py") {
        if (file.content.includes("DAG") || file.content.includes("airflow")) {
          format = "airflow";
        } else if (file.content.includes("glueContext") || file.content.includes("aws_glue_job")) {
          format = "glue";
        } else if (file.content.includes("SparkSession") || file.content.includes("pyspark")) {
          format = "spark";
        } else if (file.content.includes("pyflink")) {
          format = "flink";
        } else if (file.content.includes("django") || file.filename === "manage.py" || file.filename === "wsgi.py" || file.content.includes("django.core.wsgi")) {
          format = "django";
        } else {
          format = "unknown";
        }
      } else if (ext === "scala" || ext === "java") {
        if (file.content.includes("SparkSession") || file.content.includes("spark")) {
          format = "spark";
        } else if (file.content.includes("StreamExecutionEnvironment") || file.content.includes("flink")) {
          format = "flink";
        } else if (file.content.includes("@SpringBootApplication") || file.content.includes("@RestController") || file.content.includes("spring-boot")) {
          format = "springboot";
        } else {
          format = "unknown";
        }
      } else if (ext === "sql") {
        if (file.content.includes("ref(") || file.content.includes("source(")) {
          format = "dbt";
        } else {
          format = "unknown";
        }
      } else if (ext === "ts" || ext === "js") {
        if (file.content.includes("@pulumi/") || file.content.includes("new pulumi.")) {
          format = "pulumi";
        } else if (file.content.includes("aws-cdk-lib") || file.content.includes("Stack") || file.content.includes("Construct")) {
          format = "cdk";
        } else if (file.content.includes("@nestjs/") || file.content.includes("NestFactory") || file.filename === "nest-cli.json") {
          format = "nestjs";
        } else if (file.content.includes("express") || file.content.includes("express()") || file.content.includes("app.use(")) {
          format = "express";
        } else {
          format = "unknown";
        }
      } else if (ext === "php") {
        if (file.content.includes("Illuminate\\") || file.filename === "artisan" || file.filename.includes("Kernel.php")) {
          format = "laravel";
        } else {
          format = "unknown";
        }
      } else if (ext === "rb") {
        if (file.content.includes("Rails.application") || file.filename === "routes.rb" || file.filename === "application.rb") {
          format = "rails";
        } else {
          format = "unknown";
        }
      } else {
        format = "unknown";
      }
    }

    if (format === "terraform") {
      tfFiles.push({
        filename: file.filename,
        format: "terraform",
        content: file.content,
        ir: {},
      });
    } else if (format === "kubernetes") {
      k8sFiles.push({
        filename: file.filename,
        format: "kubernetes",
        content: file.content,
        ir: {},
      });
    } else if (format === "docker") {
      dockerFiles.push({
        filename: file.filename,
        format: "docker-compose",
        content: file.content,
        ir: {},
      });
    } else if (format === "cloudformation") {
      cfnFiles.push({
        filename: file.filename,
        format: "cloudformation",
        content: file.content,
        ir: {},
      });
    } else if (format === "pulumi") {
      pulumiFiles.push({
        filename: file.filename,
        format: "pulumi",
        content: file.content,
        ir: {},
      });
    } else if (format === "cdk") {
      cdkFiles.push({
        filename: file.filename,
        format: "cdk",
        content: file.content,
        ir: {},
      });
    } else if (format === "ansible") {
      ansibleFiles.push({
        filename: file.filename,
        format: "ansible",
        content: file.content,
        ir: {},
      });
    } else if (format === "helm") {
      helmFiles.push({
        filename: file.filename,
        format: "helm",
        content: file.content,
        ir: {},
      });
    } else if (format === "airflow") {
      airflowFiles.push({
        filename: file.filename,
        format: "airflow",
        content: file.content,
        ir: {},
      });
    } else if (format === "dbt") {
      dbtFiles.push({
        filename: file.filename,
        format: "dbt",
        content: file.content,
        ir: {},
      });
    } else if (format === "spark") {
      sparkFiles.push({
        filename: file.filename,
        format: "spark",
        content: file.content,
        ir: {},
      });
    } else if (format === "glue") {
      glueFiles.push({
        filename: file.filename,
        format: "glue",
        content: file.content,
        ir: {},
      });
    } else if (format === "flink") {
      flinkFiles.push({
        filename: file.filename,
        format: "flink",
        content: file.content,
        ir: {},
      });
    } else if (format === "laravel") {
      laravelFiles.push({
        filename: file.filename,
        format: "laravel",
        content: file.content,
        ir: {},
      });
    } else if (format === "express") {
      expressFiles.push({
        filename: file.filename,
        format: "express",
        content: file.content,
        ir: {},
      });
    } else if (format === "django") {
      djangoFiles.push({
        filename: file.filename,
        format: "django",
        content: file.content,
        ir: {},
      });
    } else if (format === "springboot") {
      springbootFiles.push({
        filename: file.filename,
        format: "springboot",
        content: file.content,
        ir: {},
      });
    } else if (format === "nestjs") {
      nestjsFiles.push({
        filename: file.filename,
        format: "nestjs",
        content: file.content,
        ir: {},
      });
    } else if (format === "rails") {
      railsFiles.push({
        filename: file.filename,
        format: "rails",
        content: file.content,
        ir: {},
      });
    } else if (format === "frontend") {
      frontendFiles.push({ filename: file.filename, format: "frontend", content: file.content, ir: {} });
    } else if (format === "cicd") {
      cicdFiles.push({ filename: file.filename, format: "cicd", content: file.content, ir: {} });
    } else if (format === "testing") {
      testingFiles.push({ filename: file.filename, format: "testing", content: file.content, ir: {} });
    } else if (format === "observability") {
      observabilityFiles.push({ filename: file.filename, format: "observability", content: file.content, ir: {} });
    } else if (format === "integrations") {
      integrationsFiles.push({ filename: file.filename, format: "integrations", content: file.content, ir: {} });
    } else if (format === "documentation") {
      documentationFiles.push({ filename: file.filename, format: "documentation", content: file.content, ir: {} });
    }
  }

  // Route Terraform files to terraform-agent-v1
  if (tfFiles.length > 0) {
    plan.routes.push({
      agentId: "terraform-agent-v1",
      format: "terraform",
      files: tfFiles,
    });
  }

  // Route Kubernetes files to kubernetes-agent
  if (k8sFiles.length > 0) {
    plan.routes.push({
      agentId: "kubernetes-agent",
      format: "kubernetes",
      files: k8sFiles,
    });
  }

  // Route Docker Compose files to docker-compose-agent
  if (dockerFiles.length > 0) {
    plan.routes.push({
      agentId: "docker-compose-agent",
      format: "docker-compose",
      files: dockerFiles,
    });
  }

  // Route CloudFormation files to cloudformation-agent
  if (cfnFiles.length > 0) {
    plan.routes.push({
      agentId: "cloudformation-agent",
      format: "cloudformation",
      files: cfnFiles,
    });
  }

  // Route Pulumi files to pulumi-agent-v1
  if (pulumiFiles.length > 0) {
    plan.routes.push({
      agentId: "pulumi-agent-v1",
      format: "pulumi",
      files: pulumiFiles,
    });
  }

  // Route CDK files to cdk-agent-v1
  if (cdkFiles.length > 0) {
    plan.routes.push({
      agentId: "cdk-agent-v1",
      format: "cdk",
      files: cdkFiles,
    });
  }

  // Route Ansible playbooks to ansible-agent-v1
  if (ansibleFiles.length > 0) {
    plan.routes.push({
      agentId: "ansible-agent-v1",
      format: "ansible",
      files: ansibleFiles,
    });
  }

  // Route Helm charts to helm-agent-v1
  if (helmFiles.length > 0) {
    plan.routes.push({
      agentId: "helm-agent-v1",
      format: "helm",
      files: helmFiles,
    });
  }

  // Route Airflow files to airflow-agent-v1
  if (airflowFiles.length > 0) {
    plan.routes.push({
      agentId: "airflow-agent-v1",
      format: "airflow",
      files: airflowFiles,
    });
  }

  // Route dbt files to dbt-agent-v1
  if (dbtFiles.length > 0) {
    plan.routes.push({
      agentId: "dbt-agent-v1",
      format: "dbt",
      files: dbtFiles,
    });
  }

  // Route Spark files to spark-agent-v1
  if (sparkFiles.length > 0) {
    plan.routes.push({
      agentId: "spark-agent-v1",
      format: "spark",
      files: sparkFiles,
    });
  }

  // Route Glue files to glue-agent-v1
  if (glueFiles.length > 0) {
    plan.routes.push({
      agentId: "glue-agent-v1",
      format: "glue",
      files: glueFiles,
    });
  }

  // Route Flink files to flink-agent-v1
  if (flinkFiles.length > 0) {
    plan.routes.push({
      agentId: "flink-agent-v1",
      format: "flink",
      files: flinkFiles,
    });
  }

  // Route Request Flow files to request-flow-agent
  if (laravelFiles.length > 0) {
    plan.routes.push({
      agentId: "request-flow-agent",
      format: "laravel",
      files: laravelFiles,
    });
  }
  if (expressFiles.length > 0) {
    plan.routes.push({
      agentId: "request-flow-agent",
      format: "express",
      files: expressFiles,
    });
  }
  if (djangoFiles.length > 0) {
    plan.routes.push({
      agentId: "request-flow-agent",
      format: "django",
      files: djangoFiles,
    });
  }
  if (springbootFiles.length > 0) {
    plan.routes.push({
      agentId: "request-flow-agent",
      format: "springboot",
      files: springbootFiles,
    });
  }
  if (nestjsFiles.length > 0) {
    plan.routes.push({
      agentId: "request-flow-agent",
      format: "nestjs",
      files: nestjsFiles,
    });
  }
  if (railsFiles.length > 0) {
    plan.routes.push({
      agentId: "request-flow-agent",
      format: "rails",
      files: railsFiles,
    });
  }

  if (frontendFiles.length > 0) {
    plan.routes.push({ agentId: "frontend-parser-v1", format: "frontend", files: frontendFiles });
  }
  if (cicdFiles.length > 0) {
    plan.routes.push({ agentId: "cicd-parser-v1", format: "cicd", files: cicdFiles });
  }
  if (testingFiles.length > 0) {
    plan.routes.push({ agentId: "testing-parser-v1", format: "testing", files: testingFiles });
  }
  if (observabilityFiles.length > 0) {
    plan.routes.push({ agentId: "observability-parser-v1", format: "observability", files: observabilityFiles });
  }
  if (integrationsFiles.length > 0) {
    plan.routes.push({ agentId: "integrations-parser-v1", format: "integrations", files: integrationsFiles });
  }
  if (documentationFiles.length > 0) {
    plan.routes.push({ agentId: "documentation-parser-v1", format: "documentation", files: documentationFiles });
  }

  return plan;
}
