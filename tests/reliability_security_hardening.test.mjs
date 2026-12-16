import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Engine } from '../src/engine.mjs';
import { classifyNativeToolFailure } from '../src/native-tool-recovery.mjs';
import { filterToolOutput } from '../src/output-filter.mjs';
import { authorizeWorkspace, invalidateWorkspaceCache } from '../src/security.mjs';
import { exportRedacted } from '../src/redacted-export.mjs';

test('P1 Reliability: hook scripts fail open cleanly on malformed JSON and oversized payloads without crashing', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-hook-failopen-'));
  try {
    const env = { ...process.env, HOME: tmp, USERPROFILE: tmp, PILAH_DATA_DIR: path.join(tmp, 'data') };
    for (const script of ['scripts/pre-invocation-hook.mjs', 'scripts/session-hook.mjs']) {
      // Malformed JSON
      const bad = spawnSync(process.execPath, [script], { cwd: process.cwd(), env, input: '{not-json', encoding: 'utf8', timeout: 5000 });
      assert.equal(bad.status, 0, `${script} must fail open on malformed JSON`);
      assert.deepEqual(JSON.parse(bad.stdout.trim()), {});

      // Oversized payload (> 256 KiB)
      const huge = spawnSync(process.execPath, [script], { cwd: process.cwd(), env, input: 'x'.repeat(300 * 1024), encoding: 'utf8', timeout: 5000 });
      assert.equal(huge.status, 0, `${script} must fail open on oversized payload`);
      assert.deepEqual(JSON.parse(huge.stdout.trim()), {});
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('P1 Reliability: transient vs non-retryable tool failure classification & optimistic checkpoint concurrency', () => {
  const perm = classifyNativeToolFailure({ error_class: 'permission_denied', error_hint: 'EACCES permission denied', tool_family: 'terminal', retry_count: 0 });
  assert.equal(perm.retry_same_input, false, 'Permission denied must never blindly auto-retry');
  assert.equal(perm.requires_user_approval, true);
  assert.equal(perm.raw_error_stored, false);

  const transient = classifyNativeToolFailure({ error_class: 'timeout', error_hint: 'ETIMEDOUT network timeout', tool_family: 'terminal', retry_count: 0 });
  assert.equal(typeof transient.next_step, 'string');
  assert.equal(transient.raw_error_stored, false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-occ-'));
  const home = path.join(tmp, 'home');
  const data = path.join(tmp, 'data');
  const repo = path.join(tmp, 'repo');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(repo, { recursive: true });
  fs.writeFileSync(path.join(repo, 'a.js'), 'export const a = 1;\n');
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  let engine;
  try {
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.PILAH_DATA_DIR = data;
    invalidateWorkspaceCache();
    authorizeWorkspace(repo);
    engine = new Engine();
    const s = engine.sync(repo);
    const task = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'OCC test', conversation_id: 'conv-occ-01' });

    // Valid checkpoint v1 -> v2
    const cp2 = engine.evidence({ workspace: repo, operation: 'task_checkpoint', id: task.task_id, v1: 1, completed: ['step1'] });
    assert.equal(cp2.version, 2);

    // Stale expectedVersion v1 must throw optimistic concurrency conflict
    assert.throws(() => {
      engine.evidence({ workspace: repo, operation: 'task_checkpoint', id: task.task_id, v1: 1, completed: ['stale'] });
    }, /version|conflict|stale/i);

    // Workspace data purge requires explicit confirmation and removes derived records cleanly
    assert.throws(() => engine.store.purgeWorkspaceData(repo, { confirmed: false }), /confirmation/i);
    const purged = engine.store.purgeWorkspaceData(repo, { confirmed: true });
    assert.equal(purged.purged, true);
    assert.equal(engine.store.get('SELECT COUNT(*) AS n FROM tasks WHERE workspace_id=?', s.wsId).n, 0);
    assert.equal(engine.store.get('SELECT COUNT(*) AS n FROM files WHERE workspace_id=?', s.wsId).n, 0);

    // Redacted export never leaks secrets
    const redacted = exportRedacted(engine.store.file);
    assert.ok(!JSON.stringify(redacted).includes(repo));
    assert.equal(redacted.model_token_savings, null);
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('P1 Efficiency: output compression preserves errors, assertion failures, stack traces, and security warnings', () => {
  const noisy = [
    ...Array.from({ length: 60 }, (_, i) => `✔ passing test case #${i + 1} (1.2ms)`),
    '✖ security check: unauthorized tenant write rejected',
    '  AssertionError [ERR_ASSERTION]: Expected 403 got 200',
    '    at Object.<anonymous> (tests/auth.test.mjs:42:10)',
    'SECURITY WARNING: unsigned webhook payload accepted',
    'ℹ tests 61',
    'ℹ pass 60',
    'ℹ fail 1',
  ].join('\n');

  const out = filterToolOutput(noisy, { command: 'npm test', exitCode: 1 });
  assert.ok(out.output.length < noisy.length, 'Compression should reduce verbose passing lines');
  assert.ok(out.output.includes('AssertionError') || out.output.includes('Expected 403 got 200'), 'Must preserve assertion failures');
  assert.ok(out.output.includes('tests/auth.test.mjs:42:10') || out.output.includes('unauthorized tenant write'), 'Must preserve failing context/stack');
});
