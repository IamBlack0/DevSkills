import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCatalogSkills, getMCPs, getSkillsForTech, getTechnologies } from '../utils/catalog.js';

test('catalog loads technologies and skills with typed source', () => {
  const techs = getTechnologies();
  assert.ok(techs.length > 0);
  const react = techs.find(t => t.id === 'react');
  assert.ok(react);
  assert.ok(react!.skillCount > 0);

  const skills = getSkillsForTech('react');
  const best = skills.find(s => s.id === 'react-best-practices');
  assert.ok(best);
  assert.equal(typeof best!.title, 'string');
  assert.equal(typeof best!.source, 'string');
});

test('catalog loads MCPs with env requirements', () => {
  const mcps = getMCPs();
  const ids = mcps.map(m => m.id);
  assert.ok(ids.includes('context7'));
  assert.ok(ids.includes('github'));

  const github = mcps.find(m => m.id === 'github')!;
  assert.ok(github.env.includes('GITHUB_PERSONAL_ACCESS_TOKEN'));

  const context7 = mcps.find(m => m.id === 'context7')!;
  assert.deepEqual(context7.env, []);
});

test('findCatalogSkills resolves by id and tech/id', () => {
  assert.equal(findCatalogSkills('react-best-practices').length, 1);
  assert.equal(findCatalogSkills('react/react-best-practices').length, 1);
  assert.equal(findCatalogSkills('react/composition-patterns')[0]?.tech, 'react');
  assert.equal(findCatalogSkills('does-not-exist').length, 0);
});
