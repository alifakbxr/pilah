import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  OFFICIAL_BASELINE_REF,
  OFFICIAL_BASELINE_SHA,
  createIsolatedBenchmarkEnv,
  collectSourceProvenance,
} from '../benchmarks/run-ab.mjs';
import { REPRESENTATIVE_TASKS_12, verifyProtectedEvaluatorIntegrity } from '../benchmarks/ab-tasks-12.mjs';
import { pairedBootstrapCI, mcnemarPairedTest, computeCostPerVerifiedTask } from '../benchmarks/ab-stats.mjs';

test('P0 Benchmark safety: pins v1.4.1 baseline, isolates HOME/plugin, removes permission bypass, and verifies 12-task suite', () => {
  assert.equal(OFFICIAL_BASELINE_REF, 'v1.4.1');
  assert.equal(OFFICIAL_BASELINE_SHA, 'fe2e7079ce6290ef25eea358fb877cc602ecda63');

  const runnerSrc = fs.readFileSync(new URL('../benchmarks/run-ab.mjs', import.meta.url), 'utf8');
  assert.ok(!runnerSrc.includes('--dangerously-skip-permissions'), 'Runner must never pass --dangerously-skip-permissions');

  const prov = collectSourceProvenance();
  assert.equal(prov.baseline_ref, 'v1.4.1');
  assert.equal(prov.baseline_sha, OFFICIAL_BASELINE_SHA);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-iso-bench-'));
  const fakeBase = path.join(tmp, 'src-base');
  fs.mkdirSync(fakeBase, { recursive: true });
  fs.writeFileSync(path.join(fakeBase, 'plugin.json'), '{"name":"pilah","version":"1.4.1"}');
  try {
    const isoNative = createIsolatedBenchmarkEnv(tmp, { condition: 'native', baselineDir: fakeBase, candidateDir: fakeBase });
    assert.equal(isoNative.plugin_active, false);
    assert.equal(isoNative.isolated_from_user_home, true);
    assert.notEqual(isoNative.home, os.homedir());

    const isoBase = createIsolatedBenchmarkEnv(tmp, { condition: 'v1.4.1', baselineDir: fakeBase, candidateDir: fakeBase });
    assert.equal(isoBase.plugin_active, true);
    assert.ok(fs.existsSync(path.join(isoBase.plugin_dir, 'plugin.json')));
    assert.equal(isoBase.oracle_isolation, 'protected_fingerprint_not_os_isolated');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  assert.equal(REPRESENTATIVE_TASKS_12.length, 12);
  assert.equal(new Set(REPRESENTATIVE_TASKS_12.map(t => t.id)).size, 12);
  for (const t of REPRESENTATIVE_TASKS_12) {
    assert.equal(t.protected_spec_sha256.length, 64);
    assert.ok(t.protected_acceptance_criteria.length >= 2);
    assert.ok(t.negative_cases.length >= 1);
  }
  const okEval = verifyProtectedEvaluatorIntegrity('a'.repeat(64), 'a'.repeat(64));
  assert.equal(okEval.intact, true);
  const badEval = verifyProtectedEvaluatorIntegrity('a'.repeat(64), 'b'.repeat(64));
  assert.equal(badEval.tampered, true);
});

test('P0 Benchmark stats: paired bootstrap CI, exact McNemar test, and Cost per Verified Task proxies', () => {
  // Small sample (< 5) refuses to report CI
  const small = pairedBootstrapCI([-10, -20, -15]);
  assert.equal(small.insufficient_sample, true);
  assert.equal(small.ci_low, null);

  // Adequate sample produces deterministic seeded CI
  const ci1 = pairedBootstrapCI([-100, -120, -90, -110, -130, -95, -105, -115], { seed: 42 });
  const ci2 = pairedBootstrapCI([-100, -120, -90, -110, -130, -95, -105, -115], { seed: 42 });
  assert.deepEqual(ci1, ci2);
  assert.equal(ci1.insufficient_sample, false);
  assert.ok(ci1.ci_low < ci1.mean && ci1.mean < ci1.ci_high);

  // McNemar omits p-value on < 5 discordant pairs
  assert.equal(mcnemarPairedTest([{ baseline: true, candidate: true }, { baseline: false, candidate: true }]).insufficient_sample, true);
  const mc = mcnemarPairedTest([
    ...Array.from({ length: 8 }, () => ({ baseline: false, candidate: true })),
    { baseline: true, candidate: false },
    { baseline: true, candidate: true },
  ]);
  assert.equal(mc.insufficient_sample, false);
  assert.ok(mc.p_value > 0 && mc.p_value < 0.05);

  // Economic metric never invents monetary cost
  const econ = computeCostPerVerifiedTask([
    { infra_success: true, task_accepted: true, wall_ms: 1000, official_total_tokens: 500 },
    { infra_success: true, task_accepted: false, wall_ms: 1000, official_total_tokens: 500 },
    { infra_success: false, task_accepted: false, wall_ms: 5000, official_total_tokens: null },
  ]);
  assert.equal(econ.infra_valid_attempts, 2);
  assert.equal(econ.verified_successful_tasks, 1);
  assert.equal(econ.wall_ms_per_verified_task, 2000);
  assert.equal(econ.official_tokens_per_verified_task, 1000);
  assert.equal(econ.monetary_cost_usd, null);
});
