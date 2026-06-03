import yaml from "js-yaml";
import { DiagramNode, SecurityWarning, Severity } from "@viewsys/shared";

interface CustomRule {
  ruleId: string;
  severity: Severity;
  title: string;
  detail: string;
  match: {
    category?: string;
    labelRegex?: string;
    sublabelRegex?: string;
  };
}

interface CustomRulesConfig {
  rules: CustomRule[];
}

/**
 * Parses viewsys-rules.yaml and applies custom checks to the synthesized diagram nodes.
 */
export function applyCustomRules(
  yamlContent: string,
  nodes: DiagramNode[]
): SecurityWarning[] {
  const warnings: SecurityWarning[] = [];

  try {
    const config = yaml.load(yamlContent) as CustomRulesConfig;
    if (!config || !Array.isArray(config.rules)) {
      return warnings;
    }

    for (const rule of config.rules) {
      if (!rule.ruleId || !rule.title || !rule.detail) continue;

      // Compile regexes
      let labelRegex: RegExp | null = null;
      let sublabelRegex: RegExp | null = null;

      if (rule.match.labelRegex) {
        try {
          labelRegex = new RegExp(rule.match.labelRegex, "i");
        } catch (err: any) {
          console.warn(`Custom Rules: Failed to compile label regex for ${rule.ruleId}: ${err.message}`);
        }
      }

      if (rule.match.sublabelRegex) {
        try {
          sublabelRegex = new RegExp(rule.match.sublabelRegex, "i");
        } catch (err: any) {
          console.warn(`Custom Rules: Failed to compile sublabel regex for ${rule.ruleId}: ${err.message}`);
        }
      }

      // Check nodes
      for (const node of nodes) {
        let isMatch = true;

        if (rule.match.category && node.category !== rule.match.category) {
          isMatch = false;
        }

        if (labelRegex && !labelRegex.test(node.label)) {
          isMatch = false;
        }

        if (sublabelRegex && !sublabelRegex.test(node.sublabel)) {
          isMatch = false;
        }

        if (isMatch) {
          warnings.push({
            ruleId: rule.ruleId,
            severity: rule.severity || "medium",
            title: rule.title,
            detail: rule.detail,
            sourceRef: node.sourceRef,
            nodeIds: [node.id],
            agentId: "custom-rules-engine",
          });
        }
      }
    }
  } catch (err: any) {
    console.error("Custom Rules: Failed to parse rules config:", err.message);
  }

  return warnings;
}
