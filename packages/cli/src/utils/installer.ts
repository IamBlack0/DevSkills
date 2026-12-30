import { mkdir, writeFile, readFile, rm, rmdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

export interface InstallTarget {
  id: string;
  label: string;
  folder: string;
}

// Agents that benefit from .agents/skills/ automatically (universal folder)
export const UNIVERSAL_AGENTS = [
  'OpenAI Codex', 'Gemini CLI', 'Cursor', 'Amp', 'OpenCode',
  'Roo Code', 'Goose', 'Windsurf', 'Factory', 'Workshop',
  'Autohand', 'OpenHands', 'Mux', 'Piebald', 'nanobot',
];

// Agents with their own dedicated skills folder (beyond universal)
export const INSTALL_TARGETS: InstallTarget[] = [
  { id: 'claude-code', label: 'Claude Code    (.claude/skills)',    folder: '.claude/skills' },
  { id: 'cursor',      label: 'Cursor         (.cursor/skills)',    folder: '.cursor/skills' },
  { id: 'gemini-cli',  label: 'Gemini CLI     (.gemini/skills)',    folder: '.gemini/skills' },
  { id: 'roo-code',    label: 'Roo Code       (.roo/skills)',       folder: '.roo/skills' },
  { id: 'opencode',    label: 'OpenCode       (.opencode/skills)',  folder: '.opencode/skills' },
  { id: 'cline',       label: 'Cline          (.cline/skills)',     folder: '.cline/skills' },
  { id: 'continue',    label: 'Continue       (.continue/skills)',  folder: '.continue/skills' },
  { id: 'junie',       label: 'Junie          (.junie/skills)',     folder: '.junie/skills' },
  { id: 'kiro',        label: 'Kiro           (.kiro/skills)',      folder: '.kiro/skills' },
  { id: 'copilot',     label: 'GitHub Copilot (.github/skills)',    folder: '.github/skills' },
];

export const UNIVERSAL_FOLDER = '.agents/skills';
export const LOCK_FILE_NAME = 'skills-lock.json';

export type Scope = 'project' | 'global';

export function isScope(value: string): value is Scope {
  return value === 'project' || value === 'global';
}

export function resolveBase(scope: Scope): string {
  return scope === 'global' ? homedir() : process.cwd();
}

// Skills install as directories: <folder>/<skill-id>/SKILL.md  (agentskills spec)
export function getSkillDir(base: string, folder: string, skillId: string): string {
  return join(base, folder, skillId);
}

export function getSkillFile(base: string, folder: string, skillId: string): string {
  return join(base, folder, skillId, 'SKILL.md');
}

export function getTargetPaths(
  skillId: string,
  clientIds: string[],
  base: string
): string[] {
  const paths: string[] = [getSkillFile(base, UNIVERSAL_FOLDER, skillId)];
  for (const id of clientIds) {
    const target = INSTALL_TARGETS.find(t => t.id === id);
    if (target) paths.push(getSkillFile(base, target.folder, skillId));
  }
  return paths;
}

export function relativePath(abs: string): string {
  const cwd = process.cwd().replace(/\\/g, '/');
  const home = homedir().replace(/\\/g, '/');
  const norm = abs.replace(/\\/g, '/');
  if (norm === cwd) return '.';
  if (norm.startsWith(cwd + '/')) return '.' + norm.slice(cwd.length);
  if (norm === home) return '~';
  if (norm.startsWith(home + '/')) return '~' + norm.slice(home.length);
  return abs;
}

/** Reverse of relativePath for paths stored in the lock file. */
export function resolveLockedPath(base: string, storedPath: string): string {
  if (storedPath.startsWith('~/')) return join(homedir(), storedPath.slice(2));
  if (storedPath === '~') return homedir();
  if (storedPath.startsWith('./')) return join(base, storedPath.slice(2));
  if (storedPath === '.') return base;
  return storedPath;
}

export interface InstallOptions {
  source?: string;
}

export async function installSkill(
  skillId: string,
  content: string,
  clientIds: string[],
  scope: Scope = 'project',
  options: InstallOptions = {}
): Promise<string[]> {
  const base = resolveBase(scope);
  const paths = getTargetPaths(skillId, clientIds, base);

  for (const p of paths) {
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, content, 'utf-8');
  }

  await updateLockFile(skillId, paths, scope, options.source ?? 'devskills-catalog');
  return paths;
}

// ── Lock file ────────────────────────────────────────────────

export interface LockedSkill {
  source: string;
  installedAt: string;
  scope: string;
  paths: string[];
}

export interface LockFile {
  version: number;
  skills: Record<string, LockedSkill>;
}

export function getLockFilePath(scope: Scope): string {
  return join(resolveBase(scope), LOCK_FILE_NAME);
}

export async function readLockFile(scope: Scope = 'project'): Promise<LockFile> {
  const lockPath = getLockFilePath(scope);
  if (!existsSync(lockPath)) return { version: 1, skills: {} };
  try {
    const raw = JSON.parse(await readFile(lockPath, 'utf-8'));
    if (raw && typeof raw === 'object' && raw.skills && typeof raw.skills === 'object') {
      return { version: raw.version ?? 1, skills: raw.skills };
    }
  } catch {
    // Corrupt lock file: treat as empty, don't throw during reads.
  }
  return { version: 1, skills: {} };
}

async function writeLockFile(scope: Scope, lock: LockFile): Promise<void> {
  const sorted: LockFile['skills'] = {};
  for (const k of Object.keys(lock.skills).sort()) sorted[k] = lock.skills[k];
  const normalized: LockFile = { version: lock.version, skills: sorted };
  await writeFile(getLockFilePath(scope), JSON.stringify(normalized, null, 2) + '\n', 'utf-8');
}

async function updateLockFile(
  skillId: string,
  paths: string[],
  scope: Scope,
  source: string
): Promise<void> {
  const lock = await readLockFile(scope);
  lock.skills[skillId] = {
    source,
    installedAt: new Date().toISOString(),
    scope,
    paths: paths.map(relativePath),
  };
  await writeLockFile(scope, lock);
}

/**
 * Remove a skill installed via the lock file.
 * Returns the removed file paths, or null if the skill is not recorded.
 */
export async function removeSkill(skillId: string, scope: Scope = 'project'): Promise<string[] | null> {
  const lock = await readLockFile(scope);
  const entry = lock.skills[skillId];
  if (!entry) return null;

  const base = resolveBase(scope);
  const removed: string[] = [];
  for (const stored of entry.paths) {
    const abs = resolveLockedPath(base, stored);
    if (!existsSync(abs)) continue;
    await rm(abs, { force: true });
    removed.push(abs);
    // Clean up the now-empty skill directory (only if empty).
    try {
      await rmdir(dirname(abs));
    } catch {
      // Directory not empty (other files) — leave it.
    }
  }

  delete lock.skills[skillId];
  await writeLockFile(scope, lock);
  return removed;
}
