import matter from 'gray-matter';

export const MAX_SKILL_BYTES = 512 * 1024; // 512 KB
const FETCH_TIMEOUT_MS = 15_000;
const SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/i;

export type SkillValidationError =
  | 'invalid-slug'
  | 'too-large'
  | 'missing-frontmatter'
  | 'missing-title'
  | 'missing-description';

export type SkillValidationResult =
  | { ok: true; title: string; description: string; source?: string }
  | { ok: false; reason: SkillValidationError };

export function isValidSlug(value: string): boolean {
  return SLUG_RE.test(value);
}

export function isDirectSkillUrl(url: string): boolean {
  return url.includes('raw.githubusercontent.com') || /\.md(\?.*)?$/.test(url);
}

/** Convert a github.com blob URL into a raw.githubusercontent.com URL. */
export function githubToRaw(url: string): string {
  if (url.includes('raw.githubusercontent.com')) return url;
  return url
    .replace('github.com', 'raw.githubusercontent.com')
    .replace('/blob/', '/');
}

export interface GithubRef {
  owner: string;
  repo: string;
  ref?: string;
  rest: string;
}

export function parseGithubUrl(url: string): GithubRef | null {
  try {
    const u = new URL(url);
    if (u.hostname !== 'github.com' && u.hostname !== 'www.github.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    const [owner, repo] = parts;
    if (!owner || !repo) return null;
    const repoName = repo.replace(/\.git$/, '');

    if (parts[2] === 'tree' || parts[2] === 'blob') {
      const ref = parts[3];
      const rest = parts.slice(4).join('/');
      return { owner, repo: repoName, ref, rest };
    }
    return { owner, repo: repoName, rest: '' };
  } catch {
    return null;
  }
}

/**
 * Candidate raw URLs for a SKILL.md inside a GitHub repository.
 * Tries main/master when no explicit ref is given; supports /tree/<ref> URLs.
 */
export function buildCandidates(baseUrl: string, skillName: string): string[] {
  const parsed = parseGithubUrl(baseUrl);
  if (!parsed) return [];

  const refs = parsed.ref ? [parsed.ref] : ['main', 'master'];
  const candidates: string[] = [];
  const seen = new Set<string>();

  const add = (url: string) => {
    if (!seen.has(url)) {
      seen.add(url);
      candidates.push(url);
    }
  };

  for (const ref of refs) {
    const raw = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${ref}`;
    if (parsed.rest) {
      add(`${raw}/${parsed.rest}/SKILL.md`);
      add(`${raw}/${parsed.rest}/${skillName}/SKILL.md`);
    }
    add(`${raw}/skills/${skillName}/SKILL.md`);
    add(`${raw}/plugins/${skillName}/skills/${skillName}/SKILL.md`);
    add(`${raw}/packages/autoskills/skills-registry/${skillName}/SKILL.md`);
    add(`${raw}/${skillName}/SKILL.md`);
    add(`${raw}/${skillName}.md`);
  }

  return candidates;
}

export async function fetchUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const contentLength = Number(res.headers.get('content-length') ?? 0);
    if (contentLength > MAX_SKILL_BYTES) return null;
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_SKILL_BYTES) return null;
    return text;
  } catch {
    return null;
  }
}

/** Validate a downloaded SKILL.md before installing it. */
export function validateSkillContent(raw: string, slug: string): SkillValidationResult {
  if (!isValidSlug(slug)) return { ok: false, reason: 'invalid-slug' };
  if (Buffer.byteLength(raw, 'utf8') > MAX_SKILL_BYTES) {
    return { ok: false, reason: 'too-large' };
  }
  if (!/^---\r?\n[\s\S]*?\r?\n---/.test(raw)) {
    return { ok: false, reason: 'missing-frontmatter' };
  }

  let data: Record<string, unknown>;
  try {
    data = matter(raw).data as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'missing-frontmatter' };
  }

  const title = typeof data.title === 'string' && data.title.trim()
    ? data.title.trim()
    : typeof data.name === 'string' ? data.name.trim() : '';
  if (!title) return { ok: false, reason: 'missing-title' };

  const description = typeof data.description === 'string' ? data.description.trim() : '';
  if (!description) return { ok: false, reason: 'missing-description' };

  const source = typeof data.source === 'string' ? data.source : undefined;
  return { ok: true, title, description, source };
}
