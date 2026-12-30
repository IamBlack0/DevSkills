import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MCPConfigError,
  buildMCPEntry,
  isSafeRepoUrl,
  mergeMCPConfig,
  writeMCPToFile,
} from '../utils/mcp.js';

test('buildMCPEntry adds -y only once to npx installs', () => {
  assert.deepEqual(buildMCPEntry({ install: 'npx @foo/bar' }), {
    command: 'npx',
    args: ['-y', '@foo/bar'],
  });
  assert.deepEqual(buildMCPEntry({ install: 'npx -y @upstash/context7-mcp@latest' }), {
    command: 'npx',
    args: ['-y', '@upstash/context7-mcp@latest'],
  });
  assert.deepEqual(buildMCPEntry({ install: 'docker run foo' }), {
    command: 'docker',
    args: ['run', 'foo'],
  });
});

test('buildMCPEntry adds env placeholders for required env keys', () => {
  const entry = buildMCPEntry({
    install: 'npx @modelcontextprotocol/server-github',
    env: ['GITHUB_PERSONAL_ACCESS_TOKEN'],
  });
  assert.deepEqual(entry.env, { GITHUB_PERSONAL_ACCESS_TOKEN: '<YOUR_GITHUB_PERSONAL_ACCESS_TOKEN>' });
});

test('mergeMCPConfig creates a new config when raw is null', () => {
  const { config, status } = mergeMCPConfig(null, { id: 'fetch', install: 'npx @mcp/fetch' });
  assert.equal(status, 'created');
  assert.deepEqual(config, {
    mcpServers: { fetch: { command: 'npx', args: ['-y', '@mcp/fetch'] } },
  });
});

test('mergeMCPConfig preserves unrelated servers and keys', () => {
  const raw = JSON.stringify({
    theme: 'dark',
    mcpServers: { existing: { command: 'node', args: ['server.js'] } },
  });
  const { config, status } = mergeMCPConfig(raw, { id: 'fetch', install: 'npx @mcp/fetch' });
  assert.equal(status, 'created');
  assert.equal((config as any).theme, 'dark');
  assert.ok((config.mcpServers as any).existing);
  assert.ok((config.mcpServers as any).fetch);

  const second = mergeMCPConfig(JSON.stringify(config), { id: 'fetch', install: 'npx @mcp/fetch' });
  assert.equal(second.status, 'updated');
});

test('mergeMCPConfig throws on invalid JSON instead of wiping config', () => {
  assert.throws(() => mergeMCPConfig('{ not json', { id: 'x', install: 'npx x' }, '/tmp/x.json'), MCPConfigError);
  assert.throws(() => mergeMCPConfig('[]', { id: 'x', install: 'npx x' }), MCPConfigError);
  assert.throws(() => mergeMCPConfig('{"mcpServers":[]}', { id: 'x', install: 'npx x' }), MCPConfigError);
});

test('writeMCPToFile never overwrites a file with invalid JSON', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devskills-mcp-'));
  try {
    const file = join(dir, 'settings.json');
    const broken = '{ "mcpServers": { broken';
    writeFileSync(file, broken, 'utf8');

    assert.throws(() => writeMCPToFile(file, { id: 'fetch', install: 'npx @mcp/fetch' }), MCPConfigError);
    assert.equal(readFileSync(file, 'utf8'), broken);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('writeMCPToFile creates and atomically updates config files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devskills-mcp-'));
  try {
    const file = join(dir, 'nested', 'mcp.json');
    assert.equal(writeMCPToFile(file, { id: 'fetch', install: 'npx @mcp/fetch' }), 'created');
    assert.equal(writeMCPToFile(file, { id: 'fetch', install: 'npx @mcp/fetch' }), 'updated');
    assert.equal(existsSync(file), true);
    assert.equal(existsSync(`${file}.tmp-${process.pid}`), false);

    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(parsed.mcpServers.fetch, { command: 'npx', args: ['-y', '@mcp/fetch'] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isSafeRepoUrl accepts only https GitHub URLs', () => {
  assert.equal(isSafeRepoUrl('https://github.com/upstash/context7'), true);
  assert.equal(isSafeRepoUrl('http://github.com/upstash/context7'), false);
  assert.equal(isSafeRepoUrl('https://evil.com/github.com'), false);
  assert.equal(isSafeRepoUrl('javascript:alert(1)'), false);
  assert.equal(isSafeRepoUrl('not a url'), false);
});
