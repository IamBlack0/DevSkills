import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface MCPEntry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export interface MCPConfig {
  mcpServers: Record<string, unknown>;
  [key: string]: unknown;
}

/** Raised when the target config file exists but is not valid JSON. */
export class MCPConfigError extends Error {
  constructor(public readonly filePath: string, reason: string) {
    super(`Invalid MCP config at ${filePath}: ${reason}`);
    this.name = 'MCPConfigError';
  }
}

type MCPInstallSpec = { install: string; env?: string[] };
type MCPMergeSpec = { id: string; install: string; env?: string[] };

export function buildMCPEntry(mcp: MCPInstallSpec): MCPEntry {
  const parts = mcp.install.trim().split(/\s+/);
  const command = parts[0];
  const args = parts.slice(1);
  if (command === 'npx' && !args.includes('-y') && !args.includes('--yes')) args.unshift('-y');

  const entry: MCPEntry = { command, args };
  if (mcp.env && mcp.env.length > 0) {
    entry.env = {};
    for (const key of mcp.env) {
      entry.env[key] = `<YOUR_${key}>`;
    }
  }
  return entry;
}

/**
 * Merge an MCP server entry into an existing config raw string.
 * Throws MCPConfigError if the existing content is not a valid JSON object,
 * so callers never silently wipe a user's configuration.
 */
export function mergeMCPConfig(
  raw: string | null,
  mcp: MCPMergeSpec,
  filePath = '',
): { config: MCPConfig; status: 'created' | 'updated' } {
  let config: MCPConfig = { mcpServers: {} };

  if (raw !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new MCPConfigError(filePath, `not valid JSON (${err instanceof Error ? err.message : String(err)})`);
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new MCPConfigError(filePath, 'root value must be a JSON object');
    }
    config = parsed as MCPConfig;
    if (config.mcpServers === undefined) {
      config.mcpServers = {};
    } else if (
      config.mcpServers === null ||
      typeof config.mcpServers !== 'object' ||
      Array.isArray(config.mcpServers)
    ) {
      throw new MCPConfigError(filePath, '"mcpServers" must be a JSON object');
    }
  }

  const wasPresent = Object.prototype.hasOwnProperty.call(config.mcpServers, mcp.id);
  config.mcpServers[mcp.id] = buildMCPEntry(mcp);
  return { config, status: wasPresent ? 'updated' : 'created' };
}

/**
 * Read-merge-write an MCP server into a JSON config file.
 * Never overwrites a file that cannot be parsed.
 */
export function writeMCPToFile(
  filePath: string,
  mcp: MCPMergeSpec,
): 'created' | 'updated' {
  const existed = existsSync(filePath);
  const raw = existed ? readFileSync(filePath, 'utf8') : null;

  const merged = mergeMCPConfig(raw, mcp, filePath);

  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  // Atomic-ish write: write to a temp file next to the target, then rename.
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  writeFileSync(tmpPath, JSON.stringify(merged.config, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, filePath);

  return merged.status;
}

/** Only allow opening https GitHub URLs coming from catalog content. */
export function isSafeRepoUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && (parsed.hostname === 'github.com' || parsed.hostname === 'www.github.com');
  } catch {
    return false;
  }
}

/** Returns env keys that the user must fill after installation. */
export function needsEnvSetup(mcp: { env?: string[] }): string[] {
  return mcp.env ?? [];
}
