import crypto from "crypto";
import { AgentFile, AgentOutput } from "@viewsys/shared";

interface CacheEntry {
  output: AgentOutput;
  timestamp: number;
}

const cacheStore = new Map<string, CacheEntry>();

/**
 * Computes a unique cache key based on the agent ID and the sorted content hashes of its input files.
 */
export function getCacheKey(agentId: string, files: AgentFile[], mode?: string): string {
  const hashes = files.map(f => {
    const hash = crypto.createHash("md5").update(f.content).digest("hex");
    return `${f.filename}:${hash}`;
  });
  hashes.sort();
  return `${agentId}-${mode || "regular"}-${hashes.join("|")}`;
}

/**
 * Retrieves a cached AgentOutput if it exists.
 */
export function getCachedOutput(key: string): AgentOutput | null {
  const entry = cacheStore.get(key);
  if (entry) {
    // Return a clone to prevent side-effects from in-place mutations
    return JSON.parse(JSON.stringify(entry.output));
  }
  return null;
}

/**
 * Stores an AgentOutput in the cache.
 */
export function setCachedOutput(key: string, output: AgentOutput) {
  cacheStore.set(key, {
    output: JSON.parse(JSON.stringify(output)),
    timestamp: Date.now(),
  });
}

/**
 * Clears all cached outputs.
 */
export function clearCache() {
  cacheStore.clear();
}
