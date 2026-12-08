import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverSkills } from '../src/skill-catalog.mjs';
import { handleHookEvent } from '../scripts/hook.mjs';
import { readHookObservations } from '../src/hook-ledger.mjs';

test('discoverSkills discovers ~/.agents/skills with ~/.gemini taking precedence on collisions', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-agy-compat-'));
  try {
    const agentsSkillA = path.join(home, '.agents', 'skills', 'shared-skill');
    const agentsSkillB = path.join(home, '.agents', 'skills', 'agents-only');
    const geminiSkillA = path.join(home, '.gemini', 'config', 'skills', 'shared-skill');
    fs.mkdirSync(agentsSkillA, { recursive: true });
    fs.mkdirSync(agentsSkillB, { recursive: true });
    fs.mkdirSync(geminiSkillA, { recursive: true });

    fs.writeFileSync(path.join(agentsSkillA, 'SKILL.md'), '---\nname: shared-skill\ndescription: From ~/.agents/skills\n---\n');
    fs.writeFileSync(path.join(agentsSkillB, 'SKILL.md'), '---\nname: agents-only\ndescription: Cross-tool user global skill\n---\n');
    fs.writeFileSync(path.join(geminiSkillA, 'SKILL.md'), '---\nname: shared-skill\ndescription: From ~/.gemini/config/skills\n---\n');

    const res = discoverSkills({ host: 'cli', home });
    const shared = res.skills.find(s => s.name === 'shared-skill');
    const onlyAgents = res.skills.find(s => s.name === 'agents-only');

    assert.ok(shared, 'shared-skill should be discovered');
    assert.equal(shared.source, 'global', '~/.gemini/config/skills must take precedence over ~/.agents/skills');
    assert.equal(shared.description, 'From ~/.gemini/config/skills');

    assert.ok(onlyAgents, '~/.agents/skills/agents-only should be discovered');
    assert.equal(onlyAgents.source, 'user-agents');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('handleHookEvent handles Stop event and cwd fallback when workspacePaths is omitted', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-stop-hook-'));
  const wsDir = path.join(baseDir, 'ws');
  fs.mkdirSync(wsDir, { recursive: true });
  try {
    const out = handleHookEvent({
      hookEventName: 'Stop',
      conversationId: 'conv-stop-1234',
      cwd: wsDir
    }, { baseDir });
    assert.deepEqual(out, {});

    const obs = readHookObservations(baseDir, { limit: 5 });
    assert.ok(obs.some(e => e.event === 'Stop' && e.outcome === 'stopped'));

    const session = JSON.parse(fs.readFileSync(path.join(baseDir, 'active-session.json'), 'utf8'));
    assert.deepEqual(session.latest.workspacePaths, [wsDir]);
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});
