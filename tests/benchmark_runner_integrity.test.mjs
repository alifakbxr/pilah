import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import {
  classifyRunOutcome,
  computeBackoffMs,
  createBenchmarkFixture,
  evaluateTaskAcceptance,
  summarizeExperiment,
  runDryRunValidation,
  resolveConditionPluginAction,
  countEvents,
  atomicWriteJson,
  BENCHMARK_TASKS
} from '../benchmarks/run-ab.mjs';
import {
  snapshotPlugin,
  swapPluginSafely,
  restorePluginSnapshot,
  computeDirectoryFingerprint
} from '../benchmarks/plugin-snapshot.mjs';

test('Phase 1: classifies 503 capacity, 429 rate limit, quota, timeout, permission, network error, and error IDs', () => {
  const cap = classifyRunOutcome({
    exitCode: 1,
    stderr: 'HTTP 503 — No capacity available for model gemini-4-hydrogen-medium (Error ID: err-cap-998877)'
  });
  assert.equal(cap.infra_success, false);
  assert.equal(cap.infra_classification, 'provider_capacity');
  assert.equal(cap.retryable, true);
  assert.equal(cap.error_id, 'err-cap-998877');

  const rl = classifyRunOutcome({ exitCode: 1, stderr: 'HTTP 429 Too Many Requests: rate limit exceeded' });
  assert.equal(rl.infra_classification, 'provider_rate_limit');
  assert.equal(rl.retryable, true);

  const quota = classifyRunOutcome({ exitCode: 1, stderr: 'Individual quota reached; insufficient credits' });
  assert.equal(quota.infra_classification, 'provider_quota');
  assert.equal(quota.retryable, false);

  const perm = classifyRunOutcome({ exitCode: 1, stderr: 'Permission denied executing run_command' });
  assert.equal(perm.infra_classification, 'permission_denied');
  assert.equal(perm.retryable, false);

  const net = classifyRunOutcome({ exitCode: 1, stderr: 'Error: ECONNRESET socket hang up' });
  assert.equal(net.infra_classification, 'network_error');
  assert.equal(net.retryable, true);

  const tout = classifyRunOutcome({ exitCode: 3, stderr: '', wallMs: 120000, timeoutMs: 120000 });
  assert.equal(tout.infra_classification, 'timeout');
  assert.equal(tout.retryable, true);

  const b1 = computeBackoffMs(1, { rand: () => 0.5 });
  const b2 = computeBackoffMs(2, { rand: () => 0.5 });
  assert.equal(b1, 1000);
  assert.equal(b2, 2000);

  // agy 1.5.30 omits denied_actions under --dangerously-skip-permissions; allow only when stderr captured cleanly
  const agy1530Ok = classifyRunOutcome({
    exitCode: 0,
    parsed: {
      status: 'SUCCESS',
      response_present: true,
      stderr_captured: true,
      stderr_error_category: null,
      tool_errors: 0,
      mechanically_complete: false,
      mechanical_reasons: ['denied_actions_not_reported']
    }
  });
  assert.equal(agy1530Ok.infra_success, true);
  assert.equal(agy1530Ok.infra_classification, 'ok');

  const uncapturedStderr = classifyRunOutcome({
    exitCode: 0,
    parsed: {
      status: 'SUCCESS',
      response_present: true,
      stderr_captured: false,
      stderr_error_category: null,
      tool_errors: 0,
      mechanically_complete: false,
      mechanical_reasons: ['denied_actions_not_reported']
    }
  });
  assert.equal(uncapturedStderr.infra_success, false);
  assert.equal(uncapturedStderr.infra_classification, 'incomplete_capture');
});

test('Phase 3: plugin snapshot, swap, rollback, missing source, and restoration failure handling', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-plug-safe-'));
  try {
    const active = path.join(tmp, 'active-plugin');
    const backup = path.join(tmp, 'backup');
    const alt = path.join(tmp, 'alt-plugin');
    fs.mkdirSync(active, { recursive: true });
    fs.mkdirSync(alt, { recursive: true });
    fs.writeFileSync(path.join(active, 'plugin.json'), '{"name":"pilah","version":"1.5.0"}');
    fs.writeFileSync(path.join(active, 'data.txt'), 'original-user-plugin');
    fs.writeFileSync(path.join(alt, 'plugin.json'), '{"name":"pilah","version":"1.4.0"}');
    fs.writeFileSync(path.join(alt, 'data.txt'), 'v140-plugin');

    const origFp = computeDirectoryFingerprint(active);
    const snap = snapshotPlugin(active, backup);
    assert.equal(snap.fingerprint.sha256, origFp.sha256);

    // Swap to alt
    swapPluginSafely(alt, active);
    assert.equal(fs.readFileSync(path.join(active, 'data.txt'), 'utf8'), 'v140-plugin');

    // Restore & verify
    const res = restorePluginSnapshot(snap, active);
    assert.equal(res.verified, true);
    assert.equal(fs.readFileSync(path.join(active, 'data.txt'), 'utf8'), 'original-user-plugin');

    // Missing source rejects before mutating active
    assert.throws(() => swapPluginSafely(path.join(tmp, 'nonexistent'), active), /Invalid plugin source/);
    assert.equal(fs.readFileSync(path.join(active, 'data.txt'), 'utf8'), 'original-user-plugin');

    // Corrupted backup causes explicit restoration failure and preserves backup
    fs.writeFileSync(path.join(backup, 'data.txt'), 'corrupted');
    assert.throws(() => restorePluginSnapshot(snap, active), /restoration verification failed/i);
    assert.ok(fs.existsSync(backup));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase 3: SIGINT/SIGTERM signal handler restores plugin snapshot before exiting', { skip: process.platform === 'win32' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-sig-test-'));
  try {
    const active = path.join(tmp, 'active');
    const backup = path.join(tmp, 'backup');
    const alt = path.join(tmp, 'alt');
    fs.mkdirSync(active, { recursive: true });
    fs.mkdirSync(alt, { recursive: true });
    fs.writeFileSync(path.join(active, 'plugin.json'), '{"v":"orig"}');
    fs.writeFileSync(path.join(alt, 'plugin.json'), '{"v":"alt"}');

    const script = `
      import { snapshotPlugin, swapPluginSafely, restorePluginSnapshot, installSignalHandlers } from ${JSON.stringify(path.resolve('benchmarks/plugin-snapshot.mjs'))};
      const snap = snapshotPlugin(${JSON.stringify(active)}, ${JSON.stringify(backup)});
      installSignalHandlers(() => restorePluginSnapshot(snap, ${JSON.stringify(active)}));
      swapPluginSafely(${JSON.stringify(alt)}, ${JSON.stringify(active)});
      process.stdout.write('READY\\n');
      setInterval(() => {}, 1000);
    `;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise((resolve, reject) => {
      child.stdout.on('data', d => {
        if (d.toString().includes('READY')) {
          child.kill('SIGTERM');
        }
      });
      child.on('exit', code => {
        try {
          assert.equal(code, 143);
          assert.equal(fs.readFileSync(path.join(active, 'plugin.json'), 'utf8'), '{"v":"orig"}');
          resolve();
        } catch (e) { reject(e); }
      });
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase 2 & 5: crash-safe atomic capture, INSUFFICIENT_SAMPLE summary, and independent acceptance checks', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-eval-int-'));
  try {
    // Evaluator detects untouched source file or regression
    const ws = path.join(tmp, 'ws');
    createBenchmarkFixture(ws);
    const t1 = BENCHMARK_TASKS.find(t => t.id === 'T1_simple_bugfix');
    const initialFail = evaluateTaskAcceptance(t1, ws, new Map());
    assert.equal(initialFail.accepted, false);

    // Fix discount.js properly
    fs.writeFileSync(
      path.join(ws, 'src', 'billing', 'discount.js'),
      'export function applyThresholdDiscount(totalCents, thresholdCents, percent) {\n  if (totalCents >= thresholdCents) return Math.round(totalCents * (1 - percent / 100));\n  return totalCents;\n}\n'
    );
    const ok = evaluateTaskAcceptance(t1, ws, new Map());
    assert.equal(ok.accepted, true);

    // Crash-safe atomic capture & summary denominator separation
    const expDir = path.join(tmp, 'exp');
    atomicWriteJson(path.join(expDir, 'attempts', 'r1.json'), {
      run_id: 'r1', condition: 'native', infra_classification: 'ok',
      usage: { input_tokens: 1000, cache_read_tokens: 2000, output_tokens: 100, thinking_tokens: 50, total_tokens: 1100 },
      wall_ms: 5000, duration_seconds: 4.2, tool_calls: 4, pilah_mcp_calls: 0,
      acceptance_result: { accepted: true }
    });
    atomicWriteJson(path.join(expDir, 'attempts', 'r2.json'), {
      run_id: 'r2', condition: 'pilah-native-first', infra_classification: 'provider_capacity',
      usage: null, wall_ms: 2000, duration_seconds: null, tool_calls: 0, pilah_mcp_calls: 0,
      retry_history: [{ attempt: 1 }, { attempt: 2 }],
      acceptance_result: null
    });
    const st = fs.statSync(path.join(expDir, 'attempts', 'r1.json'));
    if (process.platform !== 'win32') assert.equal(st.mode & 0o777, 0o600);

    const summary = summarizeExperiment(expDir);
    assert.equal(summary.sample_status, 'INSUFFICIENT_SAMPLE');
    assert.equal(summary.by_condition.native.correctness.task_acceptance_pass, 1);
    assert.equal(summary.by_condition['pilah-native-first'].infrastructure_availability.blocked_infra_runs, 1);
    assert.equal(summary.by_condition['pilah-native-first'].infrastructure_availability.retry_count, 1);
    assert.equal(summary.by_condition['pilah-native-first'].correctness.task_acceptance_fail, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase 4: runDryRunValidation passes all 10 prerequisite checks without inference', () => {
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-dryrun-repo-'));
  try {
    fs.mkdirSync(path.join(tmpRepo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpRepo, 'plugin.json'), '{"name":"pilah","version":"1.5.0"}\n');
    fs.writeFileSync(path.join(tmpRepo, 'src', 'engine.mjs'), 'export class Engine {}\n');
    const git = (...args) => {
      const r = spawnSync('git', args, { cwd: tmpRepo, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr || r.stdout);
    };
    git('init');
    git('config', 'user.email', 'ci@example.com');
    git('config', 'user.name', 'CI');
    git('add', '.');
    git('commit', '-m', 'init');
    git('tag', 'v1.4.0');

    const dry = runDryRunValidation({
      root: tmpRepo,
      outDir: path.join(tmpRepo, 'runs'),
      conditions: ['native', 'v1.4.0', 'pilah-native-first', 'pilah-optimized']
    });
    assert.equal(dry.status, 'passed', JSON.stringify(dry.checks, null, 2));
    assert.equal(dry.checks.length, 10);
    assert.ok(dry.checks.every(c => c.status === 'PASS'));
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }

  assert.deepEqual(resolveConditionPluginAction('native', { v140Dir: '/v140', candidateDir: '/cand' }), { action: 'disable', sourceDir: null });
  assert.deepEqual(resolveConditionPluginAction('v1.4.0', { v140Dir: '/v140', candidateDir: '/cand' }), { action: 'swap', sourceDir: '/v140' });
  assert.deepEqual(resolveConditionPluginAction('pilah-native-first', { v140Dir: '/v140', candidateDir: '/cand' }), { action: 'swap', sourceDir: '/cand' });
});

test('Phase 7: summarizeExperiment computes p90 only when sample size >= 5', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-p90-'));
  try {
    const expDir = path.join(tmp, 'exp');
    const walls = [1000, 2000, 3000, 4000, 5000];
    walls.forEach((w, i) => {
      atomicWriteJson(path.join(expDir, 'attempts', `r${i + 1}.json`), {
        run_id: `r${i + 1}`, task_id: 'T1_simple_bugfix', condition: 'v1.4.0', infra_classification: 'ok',
        usage: { input_tokens: 100, cache_read_tokens: 200, output_tokens: 50, thinking_tokens: 0, total_tokens: 150 },
        wall_ms: w, duration_seconds: w / 1000, tool_calls: 2, pilah_mcp_calls: 0,
        acceptance_result: { accepted: true }
      });
    });
    const summary = summarizeExperiment(expDir);
    assert.equal(summary.sample_status, 'SUFFICIENT_SAMPLE');
    assert.equal(summary.by_condition['v1.4.0'].runtime_performance.wall_ms_median, 3000);
    assert.equal(summary.by_condition['v1.4.0'].runtime_performance.wall_ms_p90, 5000);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase 7: countEvents detects agy 1.5.30 step_type=tool call_mcp_tool invocations', () => {
  const jsonl = [
    JSON.stringify({ event: 'step_update', step_update: { state: 'DONE', step_type: 'tool', tool_name: 'read_file', tool_info: { name: 'read_file', parameters: { Path: '/tmp/a.js' } } } }),
    JSON.stringify({ event: 'step_update', step_update: { state: 'DONE', step_type: 'tool', tool_name: 'call_mcp_tool', tool_info: { name: 'call_mcp_tool', parameters: { ServerName: 'pilah_pilah', ToolName: 'pilah_impact', Arguments: { workspace: '/tmp', changed: ['src/a.js'] } } } } })
  ].join('\n');
  assert.deepEqual(countEvents(jsonl), { toolCalls: 2, pilahMcpCalls: 1 });
});
