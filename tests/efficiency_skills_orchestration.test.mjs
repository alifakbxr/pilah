import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adviseOrchestration, NATIVE_CAPABILITY_REGISTRY } from '../src/orchestration-advisor.mjs';
import { setPilahMode, authorizeWorkspace } from '../src/security.mjs';
import { aggregateFailurePatterns } from '../src/instruction-drift.mjs';
import { Engine } from '../src/engine.mjs';

test('adviseOrchestration covers native capability registry, surface constraints, and abstains on simple work', () => {
  assert.ok(NATIVE_CAPABILITY_REGISTRY['/compact'].surfaces.includes('cli'));
  assert.equal(NATIVE_CAPABILITY_REGISTRY['/compact'].surfaces.includes('ide'), false);

  const simple = adviseOrchestration({
    tier: 'pro',
    surface: 'cli',
    available_commands: ['/boost', '/swarm', '/teamwork', '/compact', '/run-workflow', '/browser', '@subagent'],
    workstreams: ['one'],
    dependencies: 'high',
    file_ownership: 'shared'
  });
  assert.equal(simple.recommended, 'single-agent');
  assert.equal(simple.profile, 'minimal');

  const compactCli = adviseOrchestration({
    tier: 'free',
    surface: 'cli',
    available_commands: ['/compact'],
    context_saturated: true
  });
  assert.equal(compactCli.recommended, '/compact');

  const compactIde = adviseOrchestration({
    tier: 'free',
    surface: 'ide',
    available_commands: ['/compact'],
    context_saturated: true
  });
  assert.equal(compactIde.recommended, 'single-agent');
  assert.ok(compactIde.rejected_alternatives.some(r => r.command === '/compact'));

  const workflow = adviseOrchestration({
    tier: 'free',
    surface: 'cli',
    available_commands: ['/run-workflow'],
    repeatable_batch: true
  });
  assert.equal(workflow.recommended, '/run-workflow');

  const browser = adviseOrchestration({
    tier: 'free',
    surface: 'app',
    available_commands: ['/browser'],
    ui_verification: true
  });
  assert.equal(browser.recommended, '/browser');
});

test('file-hook skips SQLite creation on uninitialized workspaces so trivial fast-path persists', async () => {
  const { execFileSync } = await import('node:child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-filehook-fast-'));
  try {
    const ws = path.join(tmp, 'ws');
    const data = path.join(tmp, 'data');
    fs.mkdirSync(ws, { recursive: true });
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(ws, 'ui.js'), 'export const x = 1;\n');
    const payload = JSON.stringify({
      hookEventName: 'PostToolUse',
      conversationId: 'conv-fast-1234',
      workspacePaths: [ws],
      toolName: 'read_file',
      toolArgs: { Path: path.join(ws, 'ui.js') }
    });
    const out = execFileSync(process.execPath, [path.resolve('scripts/file-hook.mjs')], {
      input: payload,
      env: { ...process.env, PILAH_DATA_DIR: data, HOME: tmp, USERPROFILE: tmp },
      encoding: 'utf8'
    });
    assert.equal(out.trim(), '{}');
    assert.equal(fs.existsSync(path.join(data, 'pilah.sqlite')), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('P2 Coach aggregates recurring failure patterns across reviews, activity, and incidents without auto-applying', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-p2-coach-'));
  const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  try {
    const ws = path.join(tmp, 'ws');
    const data = path.join(tmp, 'data');
    fs.mkdirSync(ws, { recursive: true });
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(ws, 'package.json'), '{"name":"p2-coach-test"}');
    fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# Rules\nKeep edits minimal.\n');
    process.env.HOME = tmp;
    process.env.USERPROFILE = tmp;
    process.env.PILAH_DATA_DIR = data;
    authorizeWorkspace(ws);

    const engine = new Engine();
    try {
      const s = engine.sync(ws);
      const empty = aggregateFailurePatterns(engine.store, s.wsId);
      assert.equal(empty.status, 'none');
      assert.equal(empty.read_only, true);

      const now = new Date().toISOString();
      const started = engine.evidence({ workspace: ws, operation: 'task_start', task_summary: 'Test Task' });
      const taskId = started.task_id || started.id;
      for (let i = 1; i <= 2; i++) {
        engine.store.run(
          "INSERT INTO task_activity(task_id,workspace_id,conversation_id,checkpoint_sequence,kind,tool_name,target_hash,outcome,error_hash,created_at) VALUES(?,?,'conv-1',0,'terminal_command','run_command','cmdhash1','failed','errhash1',?)",
          taskId, s.wsId, now
        );
        engine.store.run(
          "INSERT INTO incidents(id,workspace_id,title,root_cause,state,revision_id,related_paths_json,criteria_json,evidence_ids_json,created_at) VALUES(?,?, 'Null token', 'Missing null check in auth', 'open', ?, '[]', '[]', '[]', ?)",
          'inc-' + i, s.wsId, s.revision, now
        );
      }

      const res = engine.context({ workspace: ws, action: 'instructions' });
      assert.equal(res.failure_patterns.status, 'available');
      assert.equal(res.failure_patterns.read_only, true);
      assert.ok(res.failure_patterns.recurring_patterns.length >= 2);
      assert.ok(res.failure_patterns.coach_proposals.every(p => p.requires_user_approval === true && p.apply_automatically === false));
    } finally {
      engine.close();
    }
  } finally {
    for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
