import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  getTargetPaths,
  installSkill,
  readLockFile,
  relativePath,
  removeSkill,
  resolveLockedPath,
} from '../utils/installer.js';

let originalCwd: string;
let workDir: string;

beforeEach(() => {
  originalCwd = process.cwd();
  workDir = mkdtempSync(join(realpathSync(tmpdir()), 'devskills-install-'));
  process.chdir(workDir);
});

afterEach(() => {
  process.chdir(originalCwd);
  rmSync(workDir, { recursive: true, force: true });
});

test('getTargetPaths always includes universal folder first', () => {
  const paths = getTargetPaths('my-skill', ['claude-code', 'cursor'], workDir);
  assert.equal(paths.length, 3);
  assert.ok(paths[0].endsWith('/.agents/skills/my-skill/SKILL.md'));
  assert.ok(paths[1].endsWith('/.claude/skills/my-skill/SKILL.md'));
  assert.ok(paths[2].endsWith('/.cursor/skills/my-skill/SKILL.md'));
});

test('getTargetPaths ignores unknown client ids', () => {
  const paths = getTargetPaths('my-skill', ['nope'], workDir);
  assert.equal(paths.length, 1);
});

test('relativePath uses ./ and ~ prefixes', () => {
  assert.equal(relativePath(join(workDir, '.agents/skills/x/SKILL.md')), './.agents/skills/x/SKILL.md');
  assert.equal(relativePath(join(workDir, '.agents/skills/x/SKILL.md')).includes('\\'), false);
  assert.equal(relativePath('/some/absolute/place'), '/some/absolute/place');
  assert.equal(relativePath(workDir), '.');
});

test('resolveLockedPath resolves stored relative paths', () => {
  assert.equal(resolveLockedPath('/base', './.agents/skills/x/SKILL.md'), '/base/.agents/skills/x/SKILL.md');
  assert.equal(resolveLockedPath('/base', '/abs/path'), '/abs/path');
});

test('installSkill writes files and lock file with source metadata', async () => {
  const content = '---\ntitle: X\n---\nbody';
  const paths = await installSkill('my-skill', content, ['claude-code'], 'project', {
    source: 'https://github.com/acme/skills',
  });

  assert.equal(paths.length, 2);
  for (const p of paths) {
    assert.equal(existsSync(p), true);
    assert.equal(readFileSync(p, 'utf8'), content);
  }

  const lock = await readLockFile('project');
  assert.ok(lock.skills['my-skill']);
  assert.equal(lock.skills['my-skill'].source, 'https://github.com/acme/skills');
  assert.equal(lock.skills['my-skill'].paths.length, 2);
  assert.equal(lock.skills['my-skill'].paths[0], './.agents/skills/my-skill/SKILL.md');
});

test('removeSkill deletes recorded files and lock entry, leaving other skills intact', async () => {
  await installSkill('skill-a', 'a', [], 'project');
  await installSkill('skill-b', 'b', ['cursor'], 'project');

  const removed = await removeSkill('skill-a', 'project');
  assert.equal(removed?.length, 1);
  assert.equal(existsSync(removed![0]), false);
  assert.equal(existsSync(join(workDir, '.agents/skills/skill-a')), false);

  const lock = await readLockFile('project');
  assert.equal(lock.skills['skill-a'], undefined);
  assert.ok(lock.skills['skill-b']);
  assert.equal(existsSync(join(workDir, '.cursor/skills/skill-b/SKILL.md')), true);

  assert.equal(await removeSkill('does-not-exist', 'project'), null);
});

test('readLockFile tolerates a corrupt lock file', async () => {
  writeFileSync(join(workDir, 'skills-lock.json'), '{broken', 'utf8');
  const lock = await readLockFile('project');
  assert.deepEqual(lock.skills, {});
});
