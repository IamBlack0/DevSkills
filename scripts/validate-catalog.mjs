#!/usr/bin/env node
// Zero-dependency catalog validator (used by CI and locally: `pnpm validate:catalog`).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = join(ROOT, 'content');

const errors = [];
const warnings = [];

function fail(file, message) {
  errors.push(`${file}: ${message}`);
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let value = m[2].trim();
    if (value.startsWith('[') && value.endsWith(']')) {
      value = value
        .slice(1, -1)
        .split(',')
        .map(s => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else {
      value = value.replace(/^["']|["']$/g, '');
    }
    data[key] = value;
  }
  return data;
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

// ── Skills ────────────────────────────────────────────────
const skillsDir = join(CONTENT, 'skills');
const skillIds = new Map();

for (const tech of readdirSync(skillsDir)) {
  const techDir = join(skillsDir, tech);
  if (!statSync(techDir).isDirectory()) continue;

  const metaPath = join(techDir, '_meta.json');
  if (!existsSync(metaPath)) {
    fail(`skills/${tech}`, 'missing _meta.json');
  } else {
    try {
      const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
      if (!isNonEmptyString(meta.label)) fail(`skills/${tech}/_meta.json`, 'missing "label"');
    } catch {
      fail(`skills/${tech}/_meta.json`, 'invalid JSON');
    }
  }

  const files = readdirSync(techDir).filter(f => f.endsWith('.md'));
  if (files.length === 0) fail(`skills/${tech}`, 'no skills found');

  for (const file of files) {
    const rel = `skills/${tech}/${file}`;
    const id = file.replace(/\.md$/, '');
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) fail(rel, `invalid skill id "${id}"`);

    if (skillIds.has(id)) warnings.push(`${rel}: duplicate skill id "${id}" (also in ${skillIds.get(id)})`);
    skillIds.set(id, rel);

    const raw = readFileSync(join(techDir, file), 'utf8');
    const data = parseFrontmatter(raw);
    if (!data) {
      fail(rel, 'missing frontmatter (--- ... ---)');
      continue;
    }
    if (!isNonEmptyString(data.title) && !isNonEmptyString(data.name)) {
      fail(rel, 'missing "title" (or "name")');
    }
    if (!isNonEmptyString(data.description)) fail(rel, 'missing "description"');
    if (data.source !== undefined && !/^https?:\/\//.test(String(data.source))) {
      fail(rel, '"source" must be an http(s) URL');
    }
    if (raw.length > 512 * 1024) fail(rel, 'file exceeds 512 KB');
  }
}

// ── MCPs ──────────────────────────────────────────────────
const mcpsDir = join(CONTENT, 'mcps');
const mcpIds = new Set();

for (const file of readdirSync(mcpsDir).filter(f => f.endsWith('.md'))) {
  const rel = `mcps/${file}`;
  const id = file.replace(/\.md$/, '');
  if (mcpIds.has(id)) fail(rel, `duplicate MCP id "${id}"`);
  mcpIds.add(id);

  const raw = readFileSync(join(mcpsDir, file), 'utf8');
  const data = parseFrontmatter(raw);
  if (!data) {
    fail(rel, 'missing frontmatter (--- ... ---)');
    continue;
  }

  for (const field of ['title', 'description', 'repo', 'install']) {
    if (!isNonEmptyString(data[field])) fail(rel, `missing required field "${field}"`);
  }
  if (!Array.isArray(data.clients) || data.clients.length === 0) {
    fail(rel, '"clients" must be a non-empty array');
  }
  if (isNonEmptyString(data.repo) && !String(data.repo).startsWith('https://github.com/')) {
    fail(rel, '"repo" must be a GitHub URL (https://github.com/...)');
  }
  if (data.env !== undefined && !Array.isArray(data.env)) {
    fail(rel, '"env" must be an array of variable names');
  }
}

const categoriesPath = join(mcpsDir, '_categories.json');
if (existsSync(categoriesPath)) {
  try {
    JSON.parse(readFileSync(categoriesPath, 'utf8'));
  } catch {
    fail('mcps/_categories.json', 'invalid JSON');
  }
}

for (const w of warnings) console.warn(`⚠️  ${w}`);

if (errors.length > 0) {
  for (const e of errors) console.error(`❌ ${e}`);
  console.error(`\n${errors.length} error(s) in the catalog.`);
  process.exit(1);
}

console.log('✅ Catalog validated successfully.');
