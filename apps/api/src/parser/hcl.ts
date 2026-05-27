export interface TerraformResource {
  resourceType: string;
  resourceName: string;
  properties: Record<string, any>;
  dependencies: string[];
  line: number;
  file: string;
}

export interface TerraformVariable {
  name: string;
  default?: any;
  type?: string;
  line: number;
}

export interface TerraformModule {
  name: string;
  source: string;
  properties: Record<string, any>;
  line: number;
}

export interface TerraformDataSource {
  dataType: string;
  dataName: string;
  properties: Record<string, any>;
  line: number;
}

export interface TerraformIR {
  type: "terraform";
  resources: TerraformResource[];
  variables: Record<string, TerraformVariable>;
  locals: Record<string, any>;
  outputs: Record<string, any>;
  providers: string[];
  modules: TerraformModule[];
  data: TerraformDataSource[];
  parseErrors: string[];
}

/**
 * Parses raw HCL string content into a structured TerraformIR representation.
 */
export function parseHCL(content: string, filename: string): TerraformIR {
  const ir: TerraformIR = {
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

  const lines = content.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    // Skip comments and empty lines
    if (line.startsWith("#") || line.startsWith("//") || line === "") {
      i++;
      continue;
    }

    // Match top level blocks: type "label1" "label2" {
    // Examples:
    // resource "aws_vpc" "main" {
    // variable "cidr" {
    // locals {
    const blockMatch = line.match(/^(\w+)\s+(?:"([^"]*)"\s+)?(?:"([^"]*)"\s+)?\{/);
    if (blockMatch) {
      const startLine = i + 1;
      const blockType = blockMatch[1];
      const label1 = blockMatch[2] || "";
      const label2 = blockMatch[3] || "";

      // Read block contents until matching closing brace
      let openBraces = 1;
      const blockLines: string[] = [];
      i++;

      while (i < lines.length && openBraces > 0) {
        const currentLine = lines[i];
        
        // Count braces, taking care of simple string literals (basic sanitization)
        let sanitisedLine = currentLine.replace(/"[^"]*"/g, '""');
        // Ignore single-line comments inside braces count
        const commentIndex = sanitisedLine.search(/#|\/\/|(?:\/\*.*?\*\/)/);
        if (commentIndex !== -1) {
          sanitisedLine = sanitisedLine.substring(0, commentIndex);
        }

        for (const char of sanitisedLine) {
          if (char === "{") openBraces++;
          if (char === "}") openBraces--;
        }

        if (openBraces > 0) {
          blockLines.push(currentLine);
        }
        i++;
      }

      const blockBody = blockLines.join("\n");
      const properties = parseBlockBody(blockBody);

      try {
        if (blockType === "resource" && label1 && label2) {
          // Extract dependencies
          const deps = extractDependencies(properties, blockBody);
          ir.resources.push({
            resourceType: label1,
            resourceName: label2,
            properties,
            dependencies: deps,
            line: startLine,
            file: filename,
          });
        } else if (blockType === "variable" && label1) {
          ir.variables[label1] = {
            name: label1,
            default: properties.default,
            type: properties.type,
            line: startLine,
          };
        } else if (blockType === "locals") {
          Object.assign(ir.locals, properties);
        } else if (blockType === "output" && label1) {
          ir.outputs[label1] = {
            value: properties.value,
            line: startLine,
          };
        } else if (blockType === "provider" && label1) {
          ir.providers.push(label1);
        } else if (blockType === "module" && label1) {
          ir.modules.push({
            name: label1,
            source: properties.source || "",
            properties,
            line: startLine,
          });
        } else if (blockType === "data" && label1 && label2) {
          ir.data.push({
            dataType: label1,
            dataName: label2,
            properties,
            line: startLine,
          });
        }
      } catch (err: any) {
        ir.parseErrors.push(`Error parsing block at line ${startLine}: ${err.message}`);
      }
    } else {
      i++;
    }
  }

  return ir;
}

/**
 * Parses block body string content into key-value properties.
 */
function parseBlockBody(body: string): Record<string, any> {
  const result: Record<string, any> = {};
  const lines = body.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line === "" || line.startsWith("#") || line.startsWith("//")) {
      i++;
      continue;
    }

    // Match simple attribute: key = value
    const attrMatch = line.match(/^([a-zA-Z0-9_-]+)\s*=\s*(.*)$/);
    if (attrMatch) {
      const key = attrMatch[1];
      let valStr = attrMatch[2].trim();

      // Check if value spans multiple lines (e.g. array, object, EOF/heredoc block)
      if (valStr.startsWith("[") && !valStr.endsWith("]")) {
        // Multi-line array
        const arrayLines = [valStr];
        i++;
        while (i < lines.length) {
          const nextLine = lines[i].trim();
          arrayLines.push(nextLine);
          if (nextLine.endsWith("]")) {
            i++;
            break;
          }
          i++;
        }
        valStr = arrayLines.join(" ");
      } else if (valStr.startsWith("<<")) {
        // Heredoc block
        const heredocMarker = valStr.replace("<<", "").trim();
        const heredocLines = [];
        i++;
        while (i < lines.length) {
          const nextLine = lines[i].trim();
          if (nextLine === heredocMarker) {
            i++;
            break;
          }
          heredocLines.push(lines[i]);
          i++;
        }
        valStr = `"${heredocLines.join("\\n")}"`;
      } else {
        i++;
      }

      result[key] = cleanValue(valStr);
    } 
    // Match nested block attribute: block_name { ... }
    else {
      const blockStart = line.match(/^([a-zA-Z0-9_-]+)\s*\{/);
      if (blockStart) {
        const blockName = blockStart[1];
        let openBraces = 1;
        const blockBodyLines = [];
        i++;

        while (i < lines.length && openBraces > 0) {
          const nextLine = lines[i];
          let sanitisedLine = nextLine.replace(/"[^"]*"/g, '""');
          for (const char of sanitisedLine) {
            if (char === "{") openBraces++;
            if (char === "}") openBraces--;
          }
          if (openBraces > 0) {
            blockBodyLines.push(nextLine);
          }
          i++;
        }
        
        result[blockName] = parseBlockBody(blockBodyLines.join("\n"));
      } else {
        i++;
      }
    }
  }

  return result;
}

/**
 * Cleans string value formats (removes quotes, converts booleans/numbers).
 */
function cleanValue(valStr: string): any {
  // Remove tailing comments
  valStr = valStr.split(/\s+#|\s+\/\//)[0].trim();

  // Strip outer quotes
  if (valStr.startsWith('"') && valStr.endsWith('"')) {
    return valStr.substring(1, valStr.length - 1);
  }

  // Booleans
  if (valStr === "true") return true;
  if (valStr === "false") return false;

  // Numbers
  if (/^\d+$/.test(valStr)) return parseInt(valStr, 10);
  if (/^\d*\.\d+$/.test(valStr)) return parseFloat(valStr);

  return valStr;
}

/**
 * Scans block properties and text body for dependencies on other resources.
 */
function extractDependencies(properties: Record<string, any>, body: string): string[] {
  const deps = new Set<string>();

  // Explicit depends_on
  if (properties.depends_on && Array.isArray(properties.depends_on)) {
    properties.depends_on.forEach((dep: string) => {
      // e.g. "aws_s3_bucket.bucket"
      const cleaned = dep.replace(/[\[\]"']/g, "").trim();
      if (cleaned) deps.add(cleaned);
    });
  } else if (typeof properties.depends_on === "string") {
    const cleaned = properties.depends_on.replace(/[\[\]"']/g, "").trim();
    if (cleaned) deps.add(cleaned);
  }

  // Implicit references like ${aws_vpc.main.id} or aws_vpc.main.id
  // Find matches for pattern: aws_something.name.attribute or ${aws_something.name.attribute}
  const refRegex = /(?:aws_[a-zA-Z0-9_-]+)\.[a-zA-Z0-9_-]+/g;
  const matches = body.match(refRegex) || [];
  for (const match of matches) {
    if (!match.startsWith("resource.")) {
      deps.add(match);
    }
  }

  return Array.from(deps);
}
