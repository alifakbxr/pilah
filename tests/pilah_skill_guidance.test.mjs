import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { authorizeWorkspace } from '../src/security.mjs';
import { recommendSkillGuidance } from '../src/skill-guidance.mjs';

test('PreInvocation suggests PILAH for a high-confidence cross-file task, not an isolated typo', () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-intent-guidance-')));
  const home = path.join(root, 'home');
  const workspace = path.join(home, 'project');
  const baseDir = path.join(root, 'state');
  fs.mkdirSync(workspace, { recursive: true });
  fs.mkdirSync(path.join(home, '.config', 'pilah'), { recursive: true });
  fs.writeFileSync(
    path.join(home, '.config', 'pilah', 'settings.json'),
    JSON.stringify({ mode: 'always-on' })
  );

  const oldHome = process.env.HOME;
  const oldUser = process.env.USERPROFILE;
  process.env.HOME = home;
  process.env.USERPROFILE = home;

  try {
    authorizeWorkspace(workspace);

    const skillDir = path.join(workspace, '.agents', 'skills', 'pilah');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      '---\\nname: pilah\\ndescription: Use PILAH for cross-file dependency mapping and tracing, codebase context retrieval, impact analysis, blast-radius assessment, and uncertain multi-file refactoring.\\n---\\n'
    );

    const payload = task => ({
      conversationId: 'conv-pilah-intent',
      workspacePaths: [workspace],
      transcriptPath: path.join(home, '.gemini', 'antigravity', 'brain', 'conv-pilah-intent', '.system_generated', 'logs', 'transcript.jsonl'),
      lastUserInput: task
    });

    const crossFile = recommendSkillGuidance(
      payload('Analyze cross-file impact and identify dependent files before refactoring'),
      baseDir
    );

    assert.equal(crossFile.injectSteps.length, 1);
    assert.match(
      crossFile.injectSteps[0].systemMessage.systemMessage,
      /pilah/
    );

    const isolated = recommendSkillGuidance(
      payload('Fix a typo in one Vue component'),
      baseDir
    );

    assert.deepEqual(isolated, {});
  } finally {
    if (oldHome === undefined) delete process.env.HOME;
    else process.env.HOME = oldHome;
    if (oldUser === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = oldUser;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
