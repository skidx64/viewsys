import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@drawsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runIntegrationsParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [];
  let suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.drawsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Drawsys Integrations & Notifications Specialist Parser. Analyze the uploaded files for third-party service integrations.

Identify:
1. Payment SDKs: Stripe, PayPal, Braintree, Square, Razorpay.
2. Notification SDKs: Twilio (SMS), SendGrid (Email), Mailgun, Firebase Cloud Messaging (Push), Amazon SES.
3. Auth providers: Auth0, Firebase Auth, Okta, Keycloak, AWS Cognito.
4. Cloud SDKs: AWS SDK (S3, SQS, SNS, Lambda), GCP client libraries, Azure SDK.
5. Messaging/Chat: Slack SDK, Discord.js, Telegram Bot API, Microsoft Teams.
6. Analytics: Google Analytics, Mixpanel, Amplitude, Segment.
7. Webhook endpoints and their signature verification status.
8. API key management: environment variables vs hardcoded.

Return a valid JSON object matching the Drawsys schema. Prefix all node IDs with 'int-'.
Create descriptive sublabels like "Stripe SDK v12 | Payment Intents + Webhooks".`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response) {
        nodes = response.nodes || [];
        edges = response.edges || [];
        warnings = response.warnings || [];
        suggestions = response.suggestions || [];
      }
    } catch (err: any) {
      parseErrors.push(`LLM analysis failed: ${err.message}. Falling back to default.`);
    }
  }

  // ─── Enhanced Offline Rule Engine ───────────────────────────────────
  if (nodes.length === 0) {

    const allContent = input.files.map(f => f.content).join("\n");
    const contentLower = allContent.toLowerCase();

    // ── Integration Detection ──
    interface IntegrationDef {
      id: string;
      label: string;
      sublabel: string;
      category: string;
      keywords: string[];
    }

    const integrationDefs: IntegrationDef[] = [
      // Payment
      { id: "int-stripe", label: "Stripe", sublabel: "Payment Processing SDK", category: "external", keywords: ["stripe", "sk_live_", "sk_test_", "paymentintent", "stripe.com"] },
      { id: "int-paypal", label: "PayPal", sublabel: "PayPal Payment SDK", category: "external", keywords: ["paypal", "paypal-rest-sdk", "@paypal/checkout"] },
      { id: "int-braintree", label: "Braintree", sublabel: "Braintree Payment Gateway", category: "external", keywords: ["braintree", "braintree-web"] },
      { id: "int-square", label: "Square", sublabel: "Square Payment API", category: "external", keywords: ["square", "squareup", "squareconnect"] },
      // Notifications
      { id: "int-twilio", label: "Twilio", sublabel: "SMS & Voice Communications", category: "external", keywords: ["twilio", "twilioClient", "sendSms"] },
      { id: "int-sendgrid", label: "SendGrid", sublabel: "Transactional Email Delivery", category: "external", keywords: ["sendgrid", "@sendgrid/mail", "sgMail"] },
      { id: "int-mailgun", label: "Mailgun", sublabel: "Email Delivery API", category: "external", keywords: ["mailgun", "mailgun-js"] },
      { id: "int-ses", label: "Amazon SES", sublabel: "AWS Email Service", category: "external", keywords: ["ses.", "aws-sdk.*ses", "sesClient", "SendEmailCommand"] },
      { id: "int-fcm", label: "Firebase Cloud Messaging", sublabel: "Push Notification Service", category: "external", keywords: ["firebase-admin", "messaging()", "fcm", "firebase.messaging"] },
      // Auth providers
      { id: "int-auth0", label: "Auth0", sublabel: "Identity & Access Management", category: "security", keywords: ["auth0", "auth0-js", "@auth0/"] },
      { id: "int-okta", label: "Okta", sublabel: "Enterprise Identity Provider", category: "security", keywords: ["okta", "@okta/"] },
      { id: "int-keycloak", label: "Keycloak", sublabel: "Open-source IAM", category: "security", keywords: ["keycloak", "keycloak-js", "keycloak-connect"] },
      { id: "int-cognito", label: "AWS Cognito", sublabel: "AWS Authentication Service", category: "security", keywords: ["cognito", "CognitoIdentityProviderClient", "aws-amplify"] },
      // Cloud SDKs
      { id: "int-aws", label: "AWS SDK", sublabel: "Amazon Web Services Client", category: "external", keywords: ["aws-sdk", "@aws-sdk/", "AWS.S3", "AWS.SQS", "AWS.SNS"] },
      { id: "int-gcp", label: "GCP Client", sublabel: "Google Cloud Platform SDK", category: "external", keywords: ["@google-cloud/", "google-cloud", "googleapis"] },
      { id: "int-azure", label: "Azure SDK", sublabel: "Microsoft Azure Client Libraries", category: "external", keywords: ["@azure/", "azure-storage", "azure-servicebus"] },
      // Messaging
      { id: "int-slack", label: "Slack", sublabel: "Slack Bot & Webhooks", category: "external", keywords: ["@slack/", "slack-sdk", "slack-bolt", "slack-webhook", "hooks.slack.com"] },
      { id: "int-discord", label: "Discord", sublabel: "Discord Bot Integration", category: "external", keywords: ["discord.js", "discord-api", "discordClient"] },
      { id: "int-telegram", label: "Telegram Bot", sublabel: "Telegram Bot API", category: "external", keywords: ["telegraf", "telegram-bot-api", "node-telegram"] },
      // Analytics
      { id: "int-segment", label: "Segment", sublabel: "Customer Data Platform", category: "external", keywords: ["segment", "analytics-node", "@segment/"] },
      { id: "int-mixpanel", label: "Mixpanel", sublabel: "Product Analytics", category: "external", keywords: ["mixpanel", "mixpanel-node"] },
    ];

    const hubNode: AgentNode = { id: "int-hub", label: "Integration Hub", sublabel: "Third-party API connections", category: "network", suggestedX: 0, suggestedY: 0, sourceRef: "integrations:1" };
    nodes.push(hubNode);

    const detectedIntegrations: string[] = [];

    integrationDefs.forEach(def => {
      const found = def.keywords.some(kw => contentLower.includes(kw.toLowerCase()));
      if (found) {
        detectedIntegrations.push(def.id);
        nodes.push({ id: def.id, label: def.label, sublabel: def.sublabel, category: def.category as any, suggestedX: 0, suggestedY: 0, sourceRef: "package.json:1" });
        edges.push({ from: "int-hub", to: def.id, label: "connects" });
      }
    });

    // Update hub sublabel with count
    hubNode.sublabel = `${detectedIntegrations.length} integration${detectedIntegrations.length !== 1 ? "s" : ""} detected`;

    // If no integrations found, remove hub and add generic
    if (detectedIntegrations.length === 0) {
      nodes.length = 0;
      nodes.push({ id: "int-generic", label: "No Integrations Detected", sublabel: "No third-party SDK patterns found", category: "external", suggestedX: 0, suggestedY: 0, sourceRef: "package.json:1" });
    }

    // ── Security Rules ──
    for (const file of input.files) {
      const content = file.content;
      const lines = content.split("\n");

      lines.forEach((line, index) => {
        const lineNum = index + 1;

        // INT-001: Stripe live secret key
        if (/sk_live_[a-zA-Z0-9]{20,}/.test(line)) {
          warnings.push({ ruleId: "INT-001", severity: "critical", title: "Hardcoded Stripe Production Secret Key", detail: "A production Stripe secret API key (sk_live_*) was found in plain text. This compromises customer payment data and violates PCI-DSS. Use environment variables.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: detectedIntegrations.includes("int-stripe") ? ["int-stripe"] : ["int-hub"] });
        }

        // INT-002: Twilio credentials
        if (/AC[a-f0-9]{32}/.test(line) && line.toLowerCase().includes("twilio")) {
          warnings.push({ ruleId: "INT-002", severity: "high", title: "Hardcoded Twilio Account SID", detail: "A Twilio Account SID is hardcoded. Combined with an Auth Token, this could allow unauthorized SMS sending and toll fraud.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: detectedIntegrations.includes("int-twilio") ? ["int-twilio"] : ["int-hub"] });
        }

        // INT-003: SendGrid API key
        if (/SG\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9_-]{43}/.test(line)) {
          warnings.push({ ruleId: "INT-003", severity: "critical", title: "Hardcoded SendGrid API Key", detail: "A SendGrid API key is committed in source. This allows sending emails as your domain, potentially for phishing.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: detectedIntegrations.includes("int-sendgrid") ? ["int-sendgrid"] : ["int-hub"] });
        }

        // INT-004: AWS access keys
        if (/AKIA[0-9A-Z]{16}/.test(line)) {
          warnings.push({ ruleId: "INT-004", severity: "critical", title: "Hardcoded AWS Access Key", detail: "An AWS Access Key ID (AKIA*) is committed in source. This can compromise your entire AWS account. Use IAM roles or environment variables.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: detectedIntegrations.includes("int-aws") ? ["int-aws"] : ["int-hub"] });
        }

        // INT-005: Webhook without signature verification
        if ((line.includes("webhook") || line.includes("Webhook")) && (line.includes("app.post") || line.includes("router.post") || line.includes("@Post"))) {
          // Check if surrounding code has signature verification
          const surroundingLines = lines.slice(Math.max(0, index - 5), Math.min(lines.length, index + 15)).join("\n");
          if (!surroundingLines.includes("signature") && !surroundingLines.includes("verify") && !surroundingLines.includes("hmac") && !surroundingLines.includes("constructEvent")) {
            warnings.push({ ruleId: "INT-005", severity: "high", title: "Webhook endpoint without signature verification", detail: "A webhook POST endpoint was found without nearby signature/HMAC verification. Unverified webhooks can be spoofed by attackers.", sourceRef: `${file.filename}:${lineNum}`, nodeIds: ["int-hub"] });
          }
        }
      });
    }

    // ── Suggestions ──
    if (input.options.includeOptimizations && detectedIntegrations.length > 0) {
      suggestions.push({ icon: "🔐", title: "Centralize API key management", detail: `${detectedIntegrations.length} third-party integrations detected. Consider using a secrets manager (AWS Secrets Manager, Vault, Doppler) instead of environment variables for rotation and audit logging.`, category: "security" });

      if (detectedIntegrations.some(id => id.includes("stripe") || id.includes("paypal"))) {
        suggestions.push({ icon: "💳", title: "Implement webhook idempotency", detail: "Payment webhooks should be processed idempotently (using event IDs) to prevent duplicate charges from retried deliveries.", category: "reliability" });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "integrations",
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
