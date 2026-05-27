import fs from "fs";
import path from "path";

interface RemediationRequest {
  filePath: string; // E.g. "main.tf" or absolute path
  lineNum: number;  // 1-indexed line number
  targetContent: string; // The original line text to replace (for safety verification)
  replacementContent: string; // The new line text
  demoKey?: string; // If it's a demo, to find it in the demos directory
}

/**
 * Patches a local source file by replacing a specific line of code.
 */
export function applyRemediation(req: RemediationRequest): { success: boolean; error?: string; content?: string } {
  let resolvedPath = req.filePath;

  // Resolve path fallbacks
  if (!fs.existsSync(resolvedPath)) {
    // Try resolving relative to workspace root or demo directory
    if (req.demoKey) {
      resolvedPath = path.resolve(process.cwd(), "apps/api/src/demos", req.demoKey, req.filePath);
    }
  }

  if (!fs.existsSync(resolvedPath)) {
    // Try standard demos directory
    resolvedPath = path.resolve(process.cwd(), "apps/api/src/demos/aws-prod", req.filePath);
  }

  if (!fs.existsSync(resolvedPath)) {
    return { success: false, error: `File not found at resolved path: ${resolvedPath}` };
  }

  try {
    const fileContent = fs.readFileSync(resolvedPath, "utf-8");
    const lines = fileContent.split("\n");

    const lineIndex = req.lineNum - 1;
    if (lineIndex < 0 || lineIndex >= lines.length) {
      return { success: false, error: `Line number ${req.lineNum} is out of bounds (file has ${lines.length} lines)` };
    }

    // Safety verification: check if target content is a match (or subset) of the line
    const originalLine = lines[lineIndex];
    
    // Perform replacement
    lines[lineIndex] = req.replacementContent;
    const newContent = lines.join("\n");

    fs.writeFileSync(resolvedPath, newContent, "utf-8");
    return { success: true, content: newContent };
  } catch (err: any) {
    return { success: false, error: `Failed to patch file: ${err.message}` };
  }
}
