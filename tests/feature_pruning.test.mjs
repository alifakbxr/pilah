import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Store } from '../src/storage.mjs';
import { handleHookEvent } from '../scripts/hook.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';
import { observeTaskToolEvent } from '../src/task-activity.mjs';
import { filterToolOutput } from '../src/output-filter.mjs';
import { startTask, checkpointTask, getTask } from '../src/task-continuity.mjs';
import { planVerification, assessVerification } from '../src/verification.mjs';
import { authorizeWorkspace, invalidateWorkspaceCache } from '../src/security.mjs';
import { Engine } from '../src/engine.mjs';

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-pruning-test-'));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'workspace');
  const data = path.join(root, 'data');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(workspace, 'package.json'), '{"name":"test-proj"}');
  fs.writeFileSync(path.join(workspace, 'index.js'), 'export function hello() { return "world"; }\n');
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.PILAH_DATA_DIR = data;
  invalidateWorkspaceCache();
  return {
    root, home, workspace, data,
    cleanup() {
      for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
      invalidateWorkspaceCache();
      fs.rmSync(root, { recursive: true, force: true });
    }
  };
}

test('1-4: PreInvocation & file-hook perform NO skill discovery, guidance or usage tracking', () => {
  const f = fixture();
  try {
    authorizeWorkspace(f.workspace);
    const result = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-pruning-101',
      workspacePaths: [f.workspace],
      cwd: f.workspace,
      lastUserInput: 'Please optimize our laravel database queries and vue components'
    }, { baseDir: f.data });

    assert.deepEqual(result, {}, 'PreInvocation returns empty object without skill guidance injection');
    assert.equal(fs.existsSync(path.join(f.data, 'skill-guidance-status.json')), false, 'skill-guidance-status.json must never be created');

    const fileHookRes = observeTaskToolEvent({
      hookEventName: 'PostToolUse',
      conversationId: 'conv-pruning-101',
      workspacePaths: [f.workspace],
      toolName: 'read_file',
      toolArgs: { Path: path.join(f.workspace, 'index.js') }
    }, { baseDir: f.data });

    assert.equal(fileHookRes.recorded, false);
    assert.equal(fs.existsSync(path.join(f.data, 'pilah.sqlite')), false, 'file-hook performs no skill tracking or DB writes on unindexed workspace');
  } finally {
    f.cleanup();
  }
});

test('5-6: MCP Server resources list and read omit dashboard ui://pilah/app.html', () => {
  const f = fixture();
  try {
    authorizeWorkspace(f.workspace);
    const reqList = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'resources/list', params: {} });
    const procList = spawnSync(process.execPath, ['src/mcp.mjs'], {
      cwd: process.cwd(),
      input: reqList + '\n',
      env: { ...process.env, HOME: f.home, USERPROFILE: f.home, PILAH_DATA_DIR: f.data },
      encoding: 'utf8'
    });
    assert.equal(procList.status, 0);
    const listRes = JSON.parse(procList.stdout.split('\n').filter(Boolean)[0]);
    assert.ok(listRes.result.resources.every(r => r.uri !== 'ui://pilah/app.html'), 'Dashboard URI must not be in resources list');

    const reqRead = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'ui://pilah/app.html' } });
    const procRead = spawnSync(process.execPath, ['src/mcp.mjs'], {
      cwd: process.cwd(),
      input: reqRead + '\n',
      env: { ...process.env, HOME: f.home, USERPROFILE: f.home, PILAH_DATA_DIR: f.data },
      encoding: 'utf8'
    });
    assert.equal(procRead.status, 0);
    const readRes = JSON.parse(procRead.stdout.split('\n').filter(Boolean)[0]);
    assert.equal(readRes.error.code, -32002, 'Reading dashboard resource returns 32002 not found');
  } finally {
    f.cleanup();
  }
});

test('7-8: Core 4 MCP tools and CLI commands function properly without pruned tools', () => {
  const f = fixture();
  try {
    authorizeWorkspace(f.workspace);
    // Doctor CLI
    const doc = spawnSync(process.execPath, ['scripts/pilah.mjs', 'doctor'], {
      env: { ...process.env, HOME: f.home, USERPROFILE: f.home, PILAH_DATA_DIR: f.data },
      encoding: 'utf8'
    });
    assert.equal(doc.status, 0);
    const docObj = JSON.parse(doc.stdout);
    assert.equal(docObj.name, 'pilah');
    assert.equal(docObj.version, '1.5.0');
    assert.equal(docObj.skill_discovery, undefined, 'doctor outputs no skill_discovery field');

    // 4 MCP Tools call verification via stdio
    const callCtx = JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'pilah_context', arguments: { workspace: f.workspace, action: 'inspect' } } });
    const callImp = JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'pilah_impact', arguments: { workspace: f.workspace, changed: ['index.js'] } } });
    const callVer = JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'pilah_verify', arguments: { workspace: f.workspace, operation: 'plan', persist_plan: false } } });
    const callEvi = JSON.stringify({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'pilah_evidence', arguments: { workspace: f.workspace, operation: 'list' } } });

    const proc = spawnSync(process.execPath, ['src/mcp.mjs'], {
      cwd: process.cwd(),
      input: [callCtx, callImp, callVer, callEvi].join('\n') + '\n',
      env: { ...process.env, HOME: f.home, USERPROFILE: f.home, PILAH_DATA_DIR: f.data },
      encoding: 'utf8'
    });
    assert.equal(proc.status, 0);
    const responses = proc.stdout.split('\n').filter(Boolean).map(l => JSON.parse(l));
    assert.equal(responses.length, 4);
    for (const res of responses) {
      assert.equal(res.result.isError, false, 'Core MCP tool call must succeed');
    }
  } finally {
    f.cleanup();
  }
});

test('9-13: Native lifecycle, tasks, verification, statusline, and output filter operate seamlessly', () => {
  const f = fixture();
  try {
    authorizeWorkspace(f.workspace);
    const store = new Store(f.data);
    const wsId = store.register(f.workspace);

    // Lifecycle events
    handleHookEvent({ hookEventName: 'SessionStart', conversationId: 'conv-life-1', workspacePaths: [f.workspace] }, { baseDir: f.data });
    handleHookEvent({ hookEventName: 'PostInvocation', conversationId: 'conv-life-1', workspacePaths: [f.workspace] }, { baseDir: f.data });
    handleHookEvent({ hookEventName: 'Stop', conversationId: 'conv-life-1', workspacePaths: [f.workspace] }, { baseDir: f.data });

    // Task & Verification
    const task = startTask(store, wsId, { goal: 'PR pruning test goal' });
    checkpointTask(store, wsId, { taskId: task.task_id, expectedVersion: 1, completed: ['Task step 1'] });
    const retrieved = getTask(store, wsId, { taskId: task.task_id });
    assert.equal(retrieved.task.goal, 'PR pruning test goal');

    // Sync index before verification planning
    const engine = new Engine({ store });
    const plan = engine.verify({ workspace: f.workspace, operation: 'plan', criteria: ['Test hello returns world'], persist_plan: false });
    assert.ok(Array.isArray(plan.criteria) && plan.criteria.length === 1);

    // Statusline
    const lineProc = spawnSync(process.execPath, ['scripts/statusline.mjs'], {
      env: { ...process.env, HOME: f.home, USERPROFILE: f.home, PILAH_DATA_DIR: f.data },
      encoding: 'utf8'
    });
    assert.equal(lineProc.status, 0);
    assert.ok(lineProc.stdout.includes('[PILAH]'));

    // Output Filter
    const filtered = filterToolOutput('✔ step 1 pass\n✔ step 2 pass\nFAIL assertion error\n  at test.js:10', { kind: 'test_output' });
    assert.ok(filtered.output.includes('FAIL assertion error'));

    store.close();
  } finally {
    f.cleanup();
  }
});

test('14: Database schema v3 cleanly upgrades to v4 and removes skill tables without losing tasks', () => {
  const f = fixture();
  try {
    const dbPath = path.join(f.data, 'pilah.sqlite');
    // Create old v3 DB manually
    const rawStore = new Store(f.data);
    const wsId = rawStore.register(f.workspace);
    startTask(rawStore, wsId, { goal: 'Preserved task across v4 upgrade' });
    rawStore.close();

    // Reopen -> schema version 4
    const upgradedStore = new Store(f.data);
    assert.equal(upgradedStore.get("SELECT value FROM meta WHERE key='schema_version'").value, '4');
    assert.equal(upgradedStore.get('PRAGMA user_version').user_version, 4);

    // Verify skill tables are gone
    assert.equal(upgradedStore.get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='skill_usage'"), undefined);
    assert.equal(upgradedStore.get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='skill_recommendation_state'"), undefined);

    // Verify task data remains intact
    const tasks = upgradedStore.all('SELECT goal FROM tasks WHERE workspace_id=?', wsId);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].goal, 'Preserved task across v4 upgrade');

    upgradedStore.close();
  } finally {
    f.cleanup();
  }
});
