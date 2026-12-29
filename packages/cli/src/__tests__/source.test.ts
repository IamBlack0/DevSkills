import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCandidates,
  githubToRaw,
  isDirectSkillUrl,
  isValidSlug,
  parseGithubUrl,
  validateSkillContent,
} from '../utils/source.js';
import { parseArgs, parseClientList } from '../utils/args.js';

test('validateSkillContent accepts a well-formed SKILL.md', () => {
  const raw = '---\ntitle: My Skill\ndescription: Does things\nsource: https://github.com/a/b\n---\n# Body';
  const result = validateSkillContent(raw, 'my-skill');
  assert.deepEqual(result, {
    ok: true,
    title: 'My Skill',
    description: 'Does things',
    source: 'https://github.com/a/b',
  });
});

test('validateSkillContent rejects missing frontmatter, title, description', () => {
  assert.deepEqual(validateSkillContent('# Just markdown', 'my-skill'), { ok: false, reason: 'missing-frontmatter' });
  assert.deepEqual(validateSkillContent('---\ndescription: x\n---\nbody', 'my-skill'), { ok: false, reason: 'missing-title' });
  assert.deepEqual(validateSkillContent('---\nname: x\n---\nbody', 'my-skill'), { ok: false, reason: 'missing-description' });
});

test('validateSkillContent rejects invalid slugs and oversized files', () => {
  const raw = '---\nname: x\ndescription: y\n---\n';
  assert.deepEqual(validateSkillContent(raw, '../evil'), { ok: false, reason: 'invalid-slug' });
  assert.deepEqual(validateSkillContent(raw, 'ok-slug').ok, true);
  const big = raw + 'a'.repeat(600 * 1024);
  assert.deepEqual(validateSkillContent(big, 'ok-slug'), { ok: false, reason: 'too-large' });
});

test('isValidSlug and isDirectSkillUrl', () => {
  assert.equal(isValidSlug('react-best-practices'), true);
  assert.equal(isValidSlug('bad slug'), false);
  assert.equal(isDirectSkillUrl('https://raw.githubusercontent.com/a/b/main/SKILL.md'), true);
  assert.equal(isDirectSkillUrl('https://github.com/a/b/blob/main/SKILL.md'), true);
  assert.equal(isDirectSkillUrl('https://github.com/a/b'), false);
});

test('githubToRaw converts blob URLs', () => {
  assert.equal(
    githubToRaw('https://github.com/a/b/blob/dev/path/SKILL.md'),
    'https://raw.githubusercontent.com/a/b/dev/path/SKILL.md'
  );
  assert.equal(
    githubToRaw('https://raw.githubusercontent.com/a/b/main/SKILL.md'),
    'https://raw.githubusercontent.com/a/b/main/SKILL.md'
  );
});

test('parseGithubUrl extracts owner, repo, ref and rest', () => {
  assert.deepEqual(parseGithubUrl('https://github.com/acme/skills'), {
    owner: 'acme', repo: 'skills', rest: '',
  });
  assert.deepEqual(parseGithubUrl('https://github.com/acme/skills/tree/v2/plugins/foo'), {
    owner: 'acme', repo: 'skills', ref: 'v2', rest: 'plugins/foo',
  });
  assert.equal(parseGithubUrl('https://gitlab.com/acme/skills'), null);
  assert.equal(parseGithubUrl('nope'), null);
});

test('buildCandidates honours an explicit ref and tries main/master otherwise', () => {
  const withRef = buildCandidates('https://github.com/acme/skills/tree/v2/pack', 'my-skill');
  assert.ok(withRef.length > 0);
  assert.ok(withRef.every(u => u.includes('/v2/')));
  assert.ok(withRef.includes('https://raw.githubusercontent.com/acme/skills/v2/pack/SKILL.md'));
  assert.ok(withRef.includes('https://raw.githubusercontent.com/acme/skills/v2/pack/my-skill/SKILL.md'));

  const noRef = buildCandidates('https://github.com/acme/skills', 'my-skill');
  assert.ok(noRef.some(u => u.includes('/main/')));
  assert.ok(noRef.some(u => u.includes('/master/')));
  assert.equal(new Set(noRef).size, noRef.length);

  assert.deepEqual(buildCandidates('https://gitlab.com/acme/skills', 'my-skill'), []);
});

test('parseArgs separates positional args, value flags and boolean flags', () => {
  const parsed = parseArgs([
    'add', 'https://github.com/a/b', '--skill', 'foo', '--scope=global', '--client', 'cursor,claude-code', '-y', '--json',
  ]);
  assert.deepEqual(parsed.positional, ['add', 'https://github.com/a/b']);
  assert.deepEqual(parsed.values, { skill: 'foo', scope: 'global', client: 'cursor,claude-code' });
  assert.equal(parsed.flags.has('yes'), true);
  assert.equal(parsed.flags.has('json'), true);
  assert.throws(() => parseArgs(['install', 'x', '--skill']), /Missing value/);
});

test('parseClientList trims and drops empty entries', () => {
  assert.deepEqual(parseClientList('cursor, claude-code ,'), ['cursor', 'claude-code']);
  assert.deepEqual(parseClientList(undefined), []);
});
