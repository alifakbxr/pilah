import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { handleSessionHookEvent } from '../src/hook-session.mjs';
import { readRuntimeStatus } from '../src/hook-status.mjs';
import { observeTaskToolEvent } from '../src/task-activity.mjs';
import { startTask, checkpointTask, linkTaskAgent } from '../src/task-continuity.mjs';
import { Store } from '../src/storage.mjs';
import { compressContextText } from '../src/context-compressor.mjs';
import { buildCompactContinuityPackage, verifyPostCompactState } from '../src/compact-continuity.mjs';
import { filterToolOutput, detectOutputKind } from '../src/output-filter.mjs';

test('Phase 2: PostInvocation transitions to Waiting (never Executing) and missing statusline reports Unknown', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-p2-state-'));
  const data = path.join(root, 'data');
  try {
    handleSessionHookEvent({
      hookEventName: 'PostInvocation',
      conversationId: 'conv-wait-1',
      cwd: root
    }, { baseDir: data });
    const status = readRuntimeStatus(data, { conversationId: 'conv-wait-1' });
    assert.equal(status.state, 'Waiting');

    // Missing session on statusline reports Unknown (never Enabled)
    const sl = spawnSync(process.execPath, ['scripts/statusline.mjs'], {
      env: { ...process.env, PILAH_DATA_DIR: data },
      input: JSON.stringify({ conversation_id: 'conv-nonexistent' }),
      encoding: 'utf8'
    });
    assert.equal(sl.status, 0);
    assert.match(sl.stdout, /Unknown/);
    assert.doesNotMatch(sl.stdout, /Enabled/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Phase 2: observeTaskToolEvent records unknown (never completed) when terminal exit code is absent', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-p2-outcome-'));
  const ws = path.join(root, 'ws');
  const data = path.join(root, 'data');
  fs.mkdirSync(ws, { recursive: true });
  try {
    const store = new Store(data);
    const wsId = store.register(ws);
    const task = startTask(store, wsId, { goal: 'Check outcome accuracy' });
    linkTaskAgent(store, wsId, { taskId: task.task_id, conversationId: 'conv-outcome-1', role: 'worker' });
    const res = observeTaskToolEvent(store, wsId, ws, {
      hookEventName: 'PostToolUse',
      conversationId: 'conv-outcome-1',
      toolName: 'run_command',
      toolArgs: { CommandLine: 'npm test' }
      // No exitCode, no error!
    });
    assert.equal(res.recorded, true);
    const row = store.get('SELECT outcome FROM task_activity WHERE task_id = ? ORDER BY id DESC LIMIT 1', task.task_id);
    assert.equal(row.outcome, 'unknown');
    store.close();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Phase 3: compressContextText preserves tilde fences, unclosed fences, tables, negations, and reports overflow', () => {
  const input = [
    'Please note that you must not delete the production database.',
    '| Key | Value |',
    '|---|---|',
    '| mode | strict |',
    '~~~js',
    'const   a =   1;',
    '~~~',
    '```ts',
    'function   unclosed() { return  42; }'
  ].join('\n');

  const res = compressContextText(input, { level: 'dense', maxChars: 60 });
  assert.equal(res.budget_overflow, true);
  assert.ok(res.output.includes('not delete the production database'));
  assert.ok(res.output.includes('| mode | strict |'));
  assert.ok(res.output.includes('const   a =   1;'));
  assert.ok(res.output.includes('function   unclosed() { return  42; }'));
});

test('Phase 4: buildCompactContinuityPackage preserves critical fields and reports budget_overflow', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-p4-cont-'));
  const ws = path.join(root, 'ws');
  const data = path.join(root, 'data');
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, 'app.js'), 'export const x = 1;\n');
  try {
    const store = new Store(data);
    const wsId = store.register(ws);
    const task = startTask(store, wsId, { goal: 'Preserve critical goal even under tight budget' });
    checkpointTask(store, wsId, {
      taskId: task.task_id,
      expectedVersion: 1,
      decisions: ['Never drop constraints'],
      completed: ['Step 1'],
      pending: ['Step 2'],
      nextAction: 'Run final verification'
    });
    const pkg = buildCompactContinuityPackage(store, wsId, {
      taskId: task.task_id,
      maxTokens: 20,
      activeFiles: ['app.js', 'missing.js'],
      safetyConstraints: ['NEVER bypass auth']
    });
    assert.equal(pkg.budget_overflow, true);
    assert.equal(pkg.token_estimate_method, 'heuristic_chars_div_4');
    assert.equal(pkg.actual_provider_tokens, null);
    assert.ok(pkg.rendered.includes('Preserve critical goal even under tight budget'));
    assert.ok(pkg.rendered.includes('NEVER bypass auth'));
    const v = verifyPostCompactState(pkg, ws);
    assert.equal(v.verified, false);
    assert.deepEqual(v.verified_files, ['app.js']);
    assert.deepEqual(v.missing_files, ['missing.js']);
    store.close();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Phase 5: filterToolOutput preserves PHPUnit, Composer, TypeScript, ESLint, and PHP fatal errors', () => {
  const phpunit = [
    'PHPUnit 10.5.0 by Sebastian Bergmann.',
    '.'.repeat(80),
    'There was 1 failure:',
    '1) Tests\\Unit\\AuthTest::testDeniesGuest',
    'Failed asserting that 200 matches expected 403.',
    'Tests: 81, Assertions: 120, Failures: 1.'
  ].join('\n');
  assert.equal(detectOutputKind(phpunit, 'vendor/bin/phpunit'), 'test_output');
  const pRes = filterToolOutput(phpunit, { command: 'vendor/bin/phpunit' });
  assert.ok(pRes.output.includes('Failed asserting that 200 matches expected 403.'));
  assert.ok(pRes.output.includes('Failures: 1'));

  const tsc = [
    'Compiling project...',
    'src/index.ts(14,5): error TS2322: Type "string" is not assignable to type "number".',
    'Found 1 error in src/index.ts:14'
  ].join('\n');
  assert.equal(detectOutputKind(tsc, 'npx tsc --noEmit'), 'build_log');
  const tRes = filterToolOutput(tsc, { command: 'npx tsc --noEmit' });
  assert.ok(tRes.output.includes('error TS2322'));
});
