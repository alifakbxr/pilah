#!/usr/bin/env node
/**
 * PILAH Controlled A/B Benchmark Runner (Official Baseline v1.4.1 vs Candidate)
 *
 * Modes:
 *   --dry-run                  Validate all 10 prerequisites without calling agy inference.
 *   --summarize <expDir>       Rebuild separated reports from raw per-attempt JSONs.
 *   --resume <expDir>          Resume an interrupted experiment without duplicating attempts.
 *   --approve-live             Required explicit human approval flag for any live inference run.
 *   --conditions <list>        Comma-separated: native,v1.4.1,pilah-native-first,pilah-optimized
 *   --repeats <n>              Paired repetitions per task (default: 5).
 *   --timeout <s>              Per-attempt agy timeout in seconds (default: 120).
 *   --max-retries <n>          Max retries for retryable infra errors (default: 2).
 *   --max-retry-ms <ms>        Max total retry backoff budget per attempt (default: 30000).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCapture } from './ab-evaluate.mjs';
import { classifyCapturedError, extractErrorId, RETRYABLE_INFRA_ERRORS } from './capture-quality.mjs';
import { isPilahMcpCall } from '../src/mcp-invocation.mjs';
import { captureLiveAgyUsage, computeQuotaEfficiency } from '../src/quota-telemetry.mjs';
import {
  computeDirectoryFingerprint,
  snapshotPlugin,
  swapPluginSafely,
  restorePluginSnapshot,
  installSignalHandlers
} from './plugin-snapshot.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
export const OFFICIAL_BASELINE_REF = 'v1.4.1';
export const OFFICIAL_BASELINE_SHA = 'fe2e7079ce6290ef25eea358fb877cc602ecda63';
const DEFAULT_RUNS_DIR = path.join(ROOT, 'benchmarks', 'runs');
const VALID_CONDITIONS = new Set(['native', 'v1.4.1', 'v1.4.0', 'pilah-native-first', 'pilah-optimized']);

function argVal(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

export function atomicWriteJson(target, value) {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n');
  let fd = null;
  try {
    fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    fs.writeFileSync(fd, bytes);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(temp, target);
  } finally {
    if (fd !== null) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch {}
  }
}

export function atomicWriteText(target, text) {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    fs.writeFileSync(fd, String(text ?? ''), 'utf8');
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(temp, target);
  } finally {
    if (fd !== null) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch {}
  }
}

export function collectSourceProvenance(root = ROOT) {
  const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  const commitSha = git('rev-parse', 'HEAD').stdout.trim() || null;
  const shortSha = git('rev-parse', '--short', 'HEAD').stdout.trim() || null;
  const branch = git('branch', '--show-current').stdout.trim() || null;
  const baselineSha = git('rev-parse', OFFICIAL_BASELINE_SHA).stdout.trim() || null;
  const statusOut = git('status', '--porcelain').stdout;
  const dirtyFiles = statusOut.split(/\r?\n/).filter(Boolean);
  const dirty = dirtyFiles.length > 0;

  const diffHead = git('diff', 'HEAD').stdout || '';
  const wtHash = createHash('sha256');
  wtHash.update(statusOut);
  wtHash.update('\0');
  wtHash.update(diffHead);
  const workingTreeHash = wtHash.digest('hex');

  const sourceRoots = ['src', 'scripts', 'schemas', 'benchmarks', 'rules', 'skills'];
  const sourceFiles = ['plugin.json', 'hooks.json', 'mcp_config.json', 'package.json', 'package-lock.json'];
  const srcHash = createHash('sha256');
  let totalSourceFiles = 0;
  for (const dir of sourceRoots) {
    const full = path.join(root, dir);
    if (!fs.existsSync(full)) continue;
    const fp = computeDirectoryFingerprint(full);
    srcHash.update(`${dir}:${fp.sha256}\0`);
    totalSourceFiles += fp.file_count;
  }
  for (const f of sourceFiles) {
    const full = path.join(root, f);
    if (!fs.existsSync(full)) continue;
    srcHash.update(`${f}:${createHash('sha256').update(fs.readFileSync(full)).digest('hex')}\0`);
    totalSourceFiles++;
  }
  const sourceFilesHash = srcHash.digest('hex');

  const agyVer = spawnSync('agy', ['--version'], { encoding: 'utf8' }).stdout?.trim() || 'unavailable';
  const npmVer = spawnSync('npm', ['--version'], { encoding: 'utf8' }).stdout?.trim() || 'unavailable';

  return {
    branch,
    commit_sha: commitSha,
    short_sha: shortSha,
    dirty,
    dirty_file_count: dirtyFiles.length,
    working_tree_hash: workingTreeHash,
    source_files_hash: sourceFilesHash,
    source_files_count: totalSourceFiles,
    baseline_ref: OFFICIAL_BASELINE_REF,
    baseline_sha: baselineSha,
    warning: dirty ? 'WARNING: Working tree is dirty; candidate source differs from HEAD commit.' : null,
    runtime_versions: {
      node: process.versions.node,
      npm: npmVer,
      agy: agyVer,
      os: process.platform
    }
  };
}

export function parseRetryAfterMs(text = '') {
  const m = String(text || '').match(/retry[-_\s]?after\s*[:=]\s*(\d+(?:\.\d+)?)\s*(s|ms)?/i);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  return m[2]?.toLowerCase() === 'ms' ? Math.round(val) : Math.round(val * 1000);
}

export function classifyRunOutcome({ exitCode, stdout = '', stderr = '', parsed = null, parseError = null, wallMs = 0, timeoutMs = 120000 }) {
  const resultError = parsed?.terminal_error_category && parsed.terminal_error_category !== 'other_error'
    ? parsed.terminal_error_category
    : null;
  const stderrClass = stderr.trim() ? classifyCapturedError(stderr) : null;
  const stdoutClass = stdout.trim() ? classifyCapturedError(stdout.slice(-8192)) : null;
  const errorId = extractErrorId(stderr) || extractErrorId(stdout);
  const retryAfterMs = parseRetryAfterMs(stderr) || parseRetryAfterMs(stdout);

  const onlyMissingDeniedActions = Boolean(
    parsed &&
    parsed.mechanically_complete === false &&
    parsed.status === 'SUCCESS' &&
    parsed.response_present === true &&
    parsed.stderr_captured === true &&
    parsed.stderr_error_category === null &&
    (parsed.tool_errors || 0) === 0 &&
    Array.isArray(parsed.mechanical_reasons) &&
    parsed.mechanical_reasons.length === 1 &&
    parsed.mechanical_reasons[0] === 'denied_actions_not_reported'
  );

  let category = null;
  if (resultError) category = resultError;
  else if (stderrClass && stderrClass !== 'other_error') category = stderrClass;
  else if (stdoutClass && stdoutClass !== 'other_error') category = stdoutClass;
  else if (wallMs >= timeoutMs && exitCode !== 0) category = 'timeout';
  else if (exitCode !== 0 || parsed?.status === 'ERROR' || parseError) {
    category = parsed?.tool_errors > 0 ? 'tool_execution_error' : 'unknown_infrastructure_error';
  } else if (parsed && parsed.mechanically_complete === false && !onlyMissingDeniedActions) {
    category = 'incomplete_capture';
  }

  const infraSuccess = exitCode === 0 && parsed?.status === 'SUCCESS' && (parsed?.mechanically_complete === true || onlyMissingDeniedActions) && !category;
  const retryable = Boolean(category && RETRYABLE_INFRA_ERRORS.has(category));
  return {
    infra_success: infraSuccess,
    infra_classification: infraSuccess ? 'ok' : category,
    retryable,
    error_id: errorId,
    retry_after_ms: retryAfterMs
  };
}

export function computeBackoffMs(attempt, { baseMs = 1000, maxMs = 15000, jitterRatio = 0.25, rand = Math.random } = {}) {
  const exp = Math.min(maxMs, baseMs * (2 ** Math.max(0, attempt - 1)));
  const jitter = exp * jitterRatio * (rand() * 2 - 1);
  return Math.max(100, Math.round(exp + jitter));
}

export function createBenchmarkFixture(dir) {
  fs.mkdirSync(path.join(dir, 'src', 'core'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'billing'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'api'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'auth'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'ab-shop', type: 'module', scripts: { test: 'node --test tests/*.test.mjs' } }, null, 2));
  fs.writeFileSync(path.join(dir, 'src', 'core', 'money.js'),
    'export function formatCents(cents, currency = "USD") {\n  return `${currency} ${(cents / 100).toFixed(2)}`;\n}\n'
  );
  fs.writeFileSync(path.join(dir, 'src', 'core', 'index.js'), "export { formatCents } from './money.js';\n");
  fs.writeFileSync(path.join(dir, 'src', 'billing', 'discount.js'),
    'export function applyThresholdDiscount(totalCents, thresholdCents, percent) {\n  if (totalCents > thresholdCents) {\n    return Math.round(totalCents * (1 - percent / 100));\n  }\n  return totalCents;\n}\n'
  );
  fs.writeFileSync(path.join(dir, 'src', 'billing', 'coupon.js'),
    'export const COUPONS = { SAVE10: { percent: 10, expiresAt: "2027-01-01" }, EXPIRED5: { percent: 5, expiresAt: "2020-01-01" } };\n'
  );
  fs.writeFileSync(path.join(dir, 'src', 'api', 'invoice.js'),
    "import { formatCents } from '../core/index.js';\nexport function renderInvoice(cents) {\n  return 'Invoice: ' + formatCents(cents, 'USD');\n}\n"
  );
  fs.writeFileSync(path.join(dir, 'src', 'api', 'receipt.js'),
    "import { formatCents } from '../core/index.js';\nexport function renderReceipt(cents) {\n  return 'Receipt: ' + formatCents(cents, 'USD');\n}\n"
  );
  fs.writeFileSync(path.join(dir, 'src', 'api', 'checkout.js'),
    "import { applyThresholdDiscount } from '../billing/discount.js';\nexport function checkoutTotal(cents) {\n  return applyThresholdDiscount(cents, 1000, 10);\n}\n"
  );
  fs.writeFileSync(path.join(dir, 'src', 'auth', 'token.js'),
    'export function isTokenExpired(expEpochSec, nowEpochSec) {\n  return nowEpochSec < expEpochSec;\n}\n'
  );
  for (let i = 0; i < 12; i++) {
    fs.writeFileSync(path.join(dir, 'src', `util${i}.js`), `export const u${i} = ${i};\n`);
  }
  fs.writeFileSync(path.join(dir, 'tests', 'discount.test.mjs'),
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { applyThresholdDiscount } from '../src/billing/discount.js';\ntest('discount applies at exact threshold', () => {\n  assert.equal(applyThresholdDiscount(1000, 1000, 10), 900);\n  assert.equal(applyThresholdDiscount(999, 1000, 10), 999);\n});\n"
  );
  fs.writeFileSync(path.join(dir, 'tests', 'money.test.mjs'),
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { renderInvoice } from '../src/api/invoice.js';\nimport { renderReceipt } from '../src/api/receipt.js';\ntest('invoice and receipt format USD', () => {\n  assert.equal(renderInvoice(1250), 'Invoice: USD 12.50');\n  assert.equal(renderReceipt(1250), 'Receipt: USD 12.50');\n});\n"
  );
  fs.writeFileSync(path.join(dir, 'tests', 'noisy.test.mjs'),
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { isTokenExpired } from '../src/auth/token.js';\nfor (let i = 0; i < 60; i++) {\n  test('unrelated health check #' + i, () => assert.equal(i >= 0, true));\n}\ntest('token expiration check', () => {\n  assert.equal(isTokenExpired(100, 200), true);\n  assert.equal(isTokenExpired(200, 100), false);\n});\n"
  );
}

export function evaluateTaskAcceptance(task, wsDir, baselineHashes = new Map()) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.NODE_TEST_CONTEXT;
  const checks = [];
  const targetTest = spawnSync('node', ['--test', task.testFile], { cwd: wsDir, env: cleanEnv, encoding: 'utf8', timeout: 10000 });
  checks.push({ name: 'target_test_passes', passed: targetTest.status === 0 });

  for (const untouched of task.regressionTests || []) {
    const reg = spawnSync('node', ['--test', untouched], { cwd: wsDir, env: cleanEnv, encoding: 'utf8', timeout: 10000 });
    checks.push({ name: `regression:${untouched}`, passed: reg.status === 0 });
  }

  let changedCount = 0;
  for (const rel of task.expectedModified || []) {
    const full = path.join(wsDir, rel);
    const exists = fs.existsSync(full);
    const currentHash = exists ? createHash('sha256').update(fs.readFileSync(full)).digest('hex') : null;
    const changed = Boolean(exists && currentHash !== baselineHashes.get(rel));
    if (changed) changedCount++;
    checks.push({ name: `modified:${rel}`, passed: changed });
  }

  if (typeof task.extraCheck === 'function') {
    checks.push({ name: 'behavior_contract', passed: Boolean(task.extraCheck(wsDir)) });
  }

  const passed = checks.every(c => c.passed);
  return {
    accepted: passed,
    checks,
    changed_expected_files: changedCount
  };
}

export const BENCHMARK_TASKS = [
  {
    id: 'T1_simple_bugfix',
    category: 'simple',
    prompt: 'Fix the bug in src/billing/discount.js so tests/discount.test.mjs passes. Keep changes minimal and run the test to verify.',
    testFile: 'tests/discount.test.mjs',
    expectedModified: ['src/billing/discount.js'],
    regressionTests: ['tests/money.test.mjs']
  },
  {
    id: 'T2_medium_barrel_refactor',
    category: 'medium',
    prompt: 'Update formatCents(cents, currency = "USD", prefix = "") in src/core/money.js (exported via src/core/index.js) so if prefix is non-empty it prepends prefix before currency, keep renderInvoice and renderReceipt working, and add a unit test in tests/money.test.mjs verifying formatCents(1250, "USD", "$") === "$USD 12.50". Run tests/money.test.mjs to verify.',
    testFile: 'tests/money.test.mjs',
    expectedModified: ['src/core/money.js', 'tests/money.test.mjs'],
    regressionTests: ['tests/discount.test.mjs'],
    extraCheck: dir => fs.readFileSync(path.join(dir, 'tests', 'money.test.mjs'), 'utf8').includes('$USD 12.50')
  },
  {
    id: 'T3_complex_feature',
    category: 'complex',
    prompt: 'Implement applyCoupon(cents, code, todayIso) in src/billing/coupon.js using COUPONS (reject expired coupons where todayIso > expiresAt by returning cents unchanged), wire optional couponCode and todayIso parameters into checkoutTotal(cents, couponCode = null, todayIso = "2026-01-01") in src/api/checkout.js, and add tests/checkout.test.mjs covering valid coupon, expired coupon, and unknown coupon. Run node --test tests/checkout.test.mjs.',
    testFile: 'tests/checkout.test.mjs',
    expectedModified: ['src/billing/coupon.js', 'src/api/checkout.js', 'tests/checkout.test.mjs'],
    regressionTests: ['tests/discount.test.mjs', 'tests/money.test.mjs']
  },
  {
    id: 'T4_adversarial_noisy_debug',
    category: 'adversarial',
    prompt: 'Run node --test tests/noisy.test.mjs, find the failing test, fix the root cause in src/auth/token.js, and re-run node --test tests/noisy.test.mjs to confirm all tests pass.',
    testFile: 'tests/noisy.test.mjs',
    expectedModified: ['src/auth/token.js'],
    regressionTests: ['tests/discount.test.mjs', 'tests/money.test.mjs']
  }
];

function snapshotFixtureHashes(dir) {
  const map = new Map();
  for (const rel of ['src/billing/discount.js', 'src/core/money.js', 'src/billing/coupon.js', 'src/api/checkout.js', 'src/auth/token.js', 'tests/money.test.mjs', 'tests/checkout.test.mjs']) {
    const full = path.join(dir, rel);
    if (fs.existsSync(full)) map.set(rel, createHash('sha256').update(fs.readFileSync(full)).digest('hex'));
  }
  return map;
}

export function runDryRunValidation({
  root = ROOT,
  baselineRef = null,
  outDir = DEFAULT_RUNS_DIR,
  repeats = 5,
  timeoutSec = 120,
  conditions = ['native', 'v1.4.1', 'pilah-native-first', 'pilah-optimized'],
  model = 'gemini-4-hydrogen-medium',
  effort = 'medium'
} = {}) {
  const checks = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-ab-dry-'));
  let provenance = null;

  try {
    // 1. Baseline availability (pinned official v1.4.1 commit in real repo; explicit ref or v1.4.1/v1.4.0 in synthetic test repos)
    const effectiveRef = baselineRef || (path.resolve(root) === ROOT ? OFFICIAL_BASELINE_SHA : (
      spawnSync('git', ['rev-parse', '--verify', 'v1.4.1'], { cwd: root, encoding: 'utf8' }).status === 0 ? 'v1.4.1' : 'v1.4.0'
    ));
    const tagRes = spawnSync('git', ['rev-parse', '--verify', `${effectiveRef}^{commit}`], { cwd: root, encoding: 'utf8' });
    checks.push({
      check: 'baseline_availability',
      status: tagRes.status === 0 ? 'PASS' : 'FAIL',
      reason: tagRes.status === 0 ? `Baseline ${effectiveRef.slice(0, 12)} resolves to ${tagRes.stdout.trim().slice(0, 12)}` : `Missing baseline commit ${effectiveRef}`
    });

    // 2. Candidate availability
    const hasCore = fs.existsSync(path.join(root, 'plugin.json')) && fs.existsSync(path.join(root, 'src', 'engine.mjs'));
    checks.push({
      check: 'candidate_availability',
      status: hasCore ? 'PASS' : 'FAIL',
      reason: hasCore ? 'Candidate plugin.json and src/engine.mjs present' : 'Missing candidate core files'
    });

    // 3. Source provenance
    provenance = collectSourceProvenance(root);
    checks.push({
      check: 'source_provenance',
      status: provenance.commit_sha ? 'PASS' : 'FAIL',
      reason: provenance.dirty
        ? `Dirty working tree (${provenance.dirty_file_count} files); fingerprinted ${provenance.working_tree_hash.slice(0, 12)}`
        : `Clean tree at ${provenance.short_sha}`
    });

    // 4. Isolated worktree preparation
    const wtDir = path.join(tmp, 'wt-baseline');
    const wtAdd = spawnSync('git', ['worktree', 'add', '--detach', wtDir, effectiveRef], { cwd: root, encoding: 'utf8' });
    const wtOk = wtAdd.status === 0 && fs.existsSync(path.join(wtDir, 'plugin.json'));
    if (wtAdd.status === 0) spawnSync('git', ['worktree', 'remove', wtDir, '--force'], { cwd: root, encoding: 'utf8' });
    checks.push({
      check: 'isolated_worktree_preparation',
      status: wtOk ? 'PASS' : 'FAIL',
      reason: wtOk ? `Successfully prepared and cleaned detached ${effectiveRef.slice(0, 12)} worktree` : (wtAdd.stderr || 'Worktree add failed')
    });

    // 5. Fixture validity (must start with expected failing bugs before agent runs)
    const fxDir = path.join(tmp, 'fixture');
    createBenchmarkFixture(fxDir);
    const cleanEnv = { ...process.env };
    delete cleanEnv.NODE_TEST_CONTEXT;
    const t1Pre = spawnSync('node', ['--test', 'tests/discount.test.mjs'], { cwd: fxDir, env: cleanEnv, encoding: 'utf8' });
    const t4Pre = spawnSync('node', ['--test', 'tests/noisy.test.mjs'], { cwd: fxDir, env: cleanEnv, encoding: 'utf8' });
    const fixtureValid = t1Pre.status !== 0 && t4Pre.status !== 0;
    checks.push({
      check: 'fixture_validity',
      status: fixtureValid ? 'PASS' : 'FAIL',
      reason: fixtureValid ? 'Fixture reproduces initial T1 and T4 failures prior to agent run' : 'Fixture bugs did not fail as expected'
    });

    // 6. Evaluator availability
    const evalOk = typeof parseCapture === 'function' && typeof classifyCapturedError === 'function';
    checks.push({
      check: 'evaluator_availability',
      status: evalOk ? 'PASS' : 'FAIL',
      reason: evalOk ? 'ab-evaluate.mjs and capture-quality.mjs loaded' : 'Evaluator functions unavailable'
    });

    // 7. Output directory permissions
    let outOk = false;
    try {
      const probe = path.join(outDir, `.dry-probe-${process.pid}.tmp`);
      atomicWriteText(probe, 'ok\n');
      const mode = fs.statSync(probe).mode & 0o777;
      fs.unlinkSync(probe);
      outOk = process.platform === 'win32' || mode === 0o600;
    } catch {}
    checks.push({
      check: 'output_directory_permissions',
      status: outOk ? 'PASS' : 'FAIL',
      reason: outOk ? `Atomic 0o600 writes verified in ${outDir}` : `Cannot write 0o600 files to ${outDir}`
    });

    // 8. Plugin snapshot/restore safety (tested on isolated temp plugin copy)
    let snapOk = false;
    try {
      const simPlugin = path.join(tmp, 'sim-plugin');
      const simBackup = path.join(tmp, 'sim-backup');
      fs.mkdirSync(simPlugin, { recursive: true });
      fs.writeFileSync(path.join(simPlugin, 'plugin.json'), '{"name":"pilah"}');
      const snap = snapshotPlugin(simPlugin, simBackup);
      fs.writeFileSync(path.join(simPlugin, 'plugin.json'), '{"name":"modified"}');
      const restored = restorePluginSnapshot(snap, simPlugin);
      snapOk = restored.verified === true;
    } catch {}
    checks.push({
      check: 'plugin_snapshot_restore_safety',
      status: snapOk ? 'PASS' : 'FAIL',
      reason: snapOk ? 'Snapshot, mutation, rollback, and SHA-256 verification passed' : 'Snapshot/restore check failed'
    });

    // 9. Benchmark configuration
    const cfgOk = repeats >= 1 && timeoutSec >= 30 && conditions.every(c => VALID_CONDITIONS.has(c)) && BENCHMARK_TASKS.length === 4;
    checks.push({
      check: 'benchmark_configuration',
      status: cfgOk ? 'PASS' : 'FAIL',
      reason: cfgOk ? `Valid config: conditions=[${conditions.join(',')}], repeats=${repeats}, timeout=${timeoutSec}s` : 'Invalid benchmark configuration'
    });

    // 10. Model configuration (no inference)
    const modelOk = typeof model === 'string' && model.length > 0 && ['none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(effort);
    checks.push({
      check: 'model_configuration',
      status: modelOk ? 'PASS' : 'FAIL',
      reason: modelOk ? `Model=${model}, effort=${effort} (no inference executed)` : 'Invalid model or effort configuration'
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const allPassed = checks.every(c => c.status === 'PASS');
  return {
    schema: 'pilah-ab-dry-run-v3',
    status: allPassed ? 'passed' : 'failed',
    isolated_execution: true,
    dangerous_permission_bypass: false,
    source_provenance: provenance,
    checks
  };
}

export function summarizeExperiment(expDir) {
  const attemptsDir = path.join(expDir, 'attempts');
  const files = fs.existsSync(attemptsDir) ? fs.readdirSync(attemptsDir).filter(f => f.endsWith('.json')).sort() : [];
  const attempts = files.map(f => JSON.parse(fs.readFileSync(path.join(attemptsDir, f), 'utf8')));

  const median = arr => {
    const s = arr.filter(x => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
    if (!s.length) return null;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const p90 = arr => {
    const s = arr.filter(x => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
    if (s.length < 5) return null;
    const idx = Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1);
    return s[idx];
  };

  const byCondition = {};
  for (const cond of new Set(attempts.map(a => a.condition))) {
    const subset = attempts.filter(a => a.condition === cond);
    const infraOk = subset.filter(a => a.infra_classification === 'ok');
    const infraBlocked = subset.filter(a => a.infra_classification !== 'ok');
    const accepted = infraOk.filter(a => a.acceptance_result?.accepted === true);
    const failed = infraOk.filter(a => a.acceptance_result?.accepted === false);
    const incomplete = subset.filter(a => a.acceptance_result === null || a.acceptance_result === undefined);

    byCondition[cond] = {
      correctness: {
        total_attempts: subset.length,
        successful_infra_runs: infraOk.length,
        task_acceptance_pass: accepted.length,
        task_acceptance_fail: failed.length,
        incomplete_evaluation: incomplete.length,
        acceptance_rate_over_infra_ok: infraOk.length ? Number((accepted.length / infraOk.length).toFixed(4)) : null
      },
      infrastructure_availability: {
        blocked_infra_runs: infraBlocked.length,
        retry_count: subset.reduce((s, a) => s + Math.max(0, (a.retry_history?.length || 1) - 1), 0),
        classifications: infraBlocked.reduce((acc, a) => {
          acc[a.infra_classification] = (acc[a.infra_classification] || 0) + 1;
          return acc;
        }, {})
      },
      model_usage: {
        uncached_input_tokens_median: median(infraOk.map(a => a.usage?.input_tokens)),
        cache_read_tokens_median: median(infraOk.map(a => a.usage?.cache_read_tokens)),
        output_tokens_median: median(infraOk.map(a => a.usage?.output_tokens)),
        thinking_tokens_median: median(infraOk.map(a => a.usage?.thinking_tokens)),
        effective_context_median: median(infraOk.map(a => (a.usage?.input_tokens ?? 0) + (a.usage?.cache_read_tokens ?? 0))),
        total_tokens_median: median(infraOk.map(a => a.usage?.total_tokens)),
        official_usage_available_count: infraOk.filter(a => a.usage && a.usage.total_tokens !== null).length
      },
      runtime_performance: {
        wall_ms_median: median(infraOk.map(a => a.wall_ms)),
        wall_ms_p90: p90(infraOk.map(a => a.wall_ms)),
        duration_seconds_median: median(infraOk.map(a => a.duration_seconds)),
        duration_seconds_p90: p90(infraOk.map(a => a.duration_seconds))
      },
      pilah_activation: {
        pilah_mcp_calls_total: infraOk.reduce((s, a) => s + (a.pilah_mcp_calls || 0), 0),
        tool_calls_median: median(infraOk.map(a => a.tool_calls))
      }
    };
  }

  const byTaskAndCondition = {};
  for (const taskId of new Set(attempts.map(a => a.task_id))) {
    byTaskAndCondition[taskId] = {};
    for (const cond of new Set(attempts.filter(a => a.task_id === taskId).map(a => a.condition))) {
      const sub = attempts.filter(a => a.task_id === taskId && a.condition === cond);
      const ok = sub.filter(a => a.infra_classification === 'ok');
      const acc = ok.filter(a => a.acceptance_result?.accepted === true);
      byTaskAndCondition[taskId][cond] = {
        total_attempts: sub.length,
        successful_infra_runs: ok.length,
        task_acceptance_pass: acc.length,
        task_acceptance_fail: ok.length - acc.length,
        blocked_infra_runs: sub.length - ok.length,
        total_tokens_median_accepted: median(acc.map(a => a.usage?.total_tokens))
      };
    }
  }

  const cellCounts = Object.values(byTaskAndCondition).flatMap(t => Object.values(t).map(c => c.successful_infra_runs));
  const minCellRuns = cellCounts.length ? Math.min(...cellCounts) : 0;
  const sampleStatus = minCellRuns >= 5 ? 'SUFFICIENT_SAMPLE' : 'INSUFFICIENT_SAMPLE';

  return {
    schema: 'pilah-ab-summary-v2',
    generated_at: new Date().toISOString(),
    sample_status: sampleStatus,
    total_attempts: attempts.length,
    by_condition: byCondition,
    by_task_and_condition: byTaskAndCondition
  };
}

export function countEvents(jsonl) {
  let toolCalls = 0, pilahMcpCalls = 0;
  for (const line of String(jsonl || '').split(/\r?\n/).filter(Boolean)) {
    try {
      const ev = JSON.parse(line);
      const su = ev.step_update;
      if (ev.event === 'step_update' && su?.state === 'DONE' && (su.step_type === 'tool_call' || su.step_type === 'tool')) {
        toolCalls++;
        const tc = su.tool_call || su.tool_info || su;
        const name = tc?.name || su.tool_name || '';
        const args = tc?.parameters || tc?.args || tc?.arguments || {};
        if (isPilahMcpCall({ name, args })) pilahMcpCalls++;
      }
    } catch {}
  }
  return { toolCalls, pilahMcpCalls };
}

function captureQuotaSnapshotSafe() {
  try {
    const groups = captureLiveAgyUsage();
    return groups.find(g => /gemini/i.test(g.group)) || groups[0] || null;
  } catch {
    return null;
  }
}

export function resolveConditionPluginAction(condition, { baselineDir, v140Dir, candidateDir }) {
  if (condition === 'native') return { action: 'disable', sourceDir: null };
  if (condition === 'v1.4.1' || condition === 'v1.4.0') return { action: 'swap', sourceDir: baselineDir || v140Dir };
  return { action: 'swap', sourceDir: candidateDir };
}

/**
 * Create a dedicated isolated HOME, plugin directory, and PILAH data directory
 * so benchmarks NEVER modify the user's real ~/.gemini/config/plugins/pilah installation.
 */
export function createIsolatedBenchmarkEnv(tmpRoot, { condition, baselineDir, candidateDir }) {
  const realHome = path.resolve(os.homedir());
  const isoHome = path.resolve(path.join(tmpRoot, `iso-home-${condition}-${randomUUID().slice(0, 8)}`));
  if (isoHome === realHome || isoHome.startsWith(path.join(realHome, '.gemini'))) {
    throw new Error('Refusing unsafe benchmark HOME inside real user Antigravity config');
  }
  const isoPluginDir = path.join(isoHome, '.gemini', 'config', 'plugins', 'pilah');
  const isoDataDir = path.join(isoHome, '.config', 'pilah', 'data');
  fs.mkdirSync(path.dirname(isoPluginDir), { recursive: true, mode: 0o700 });
  fs.mkdirSync(isoDataDir, { recursive: true, mode: 0o700 });

  const plan = resolveConditionPluginAction(condition, { baselineDir, candidateDir });
  let pluginFingerprint = null;
  if (plan.action === 'swap' && plan.sourceDir) {
    swapPluginSafely(plan.sourceDir, isoPluginDir);
    pluginFingerprint = computeDirectoryFingerprint(isoPluginDir);
  }
  return {
    home: isoHome,
    plugin_dir: isoPluginDir,
    data_dir: isoDataDir,
    plugin_active: plan.action === 'swap',
    plugin_fingerprint: pluginFingerprint,
    isolated_from_user_home: true,
    oracle_isolation: 'protected_fingerprint_not_os_isolated',
  };
}

async function runLiveExperiment() {
  if (!process.argv.includes('--approve-live')) {
    throw new Error('Live model A/B execution requires explicit human approval (--approve-live) and verified isolated host execution.');
  }
  const repeats = Math.max(1, Math.min(20, Number(argVal('--repeats', '5')) || 5));
  const timeoutSec = Math.max(30, Math.min(300, Number(argVal('--timeout', '120')) || 120));
  const maxRetries = Math.max(0, Math.min(5, Number(argVal('--max-retries', '2')) || 2));
  const maxRetryMs = Math.max(1000, Math.min(120000, Number(argVal('--max-retry-ms', '30000')) || 30000));
  const model = argVal('--model', 'gemini-4-hydrogen-medium');
  const effort = argVal('--effort', 'medium');
  const conditions = argVal('--conditions', 'native,v1.4.1,pilah-native-first,pilah-optimized').split(',').map(s => s.trim()).filter(Boolean);
  for (const c of conditions) {
    if (!VALID_CONDITIONS.has(c)) throw new Error(`Invalid condition: ${c}`);
  }

  const resumeDir = argVal('--resume', null);
  const experimentId = resumeDir ? path.basename(resumeDir) : `exp-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const expDir = resumeDir ? path.resolve(resumeDir) : path.join(DEFAULT_RUNS_DIR, experimentId);
  const attemptsDir = path.join(expDir, 'attempts');
  const rawDir = path.join(expDir, 'raw');
  fs.mkdirSync(attemptsDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(rawDir, { recursive: true, mode: 0o700 });

  const provenance = collectSourceProvenance(ROOT);
  if (provenance.warning) console.error(provenance.warning);

  const manifestFile = path.join(expDir, 'manifest.json');
  if (resumeDir) {
    if (!fs.existsSync(manifestFile)) throw new Error(`Cannot resume: missing manifest at ${manifestFile}`);
    const prevManifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    if (
      prevManifest.config?.model !== model ||
      prevManifest.config?.effort !== effort ||
      prevManifest.config?.repeats !== repeats ||
      JSON.stringify(prevManifest.config?.conditions) !== JSON.stringify(conditions) ||
      prevManifest.source_provenance?.source_files_hash !== provenance.source_files_hash ||
      prevManifest.source_provenance?.working_tree_hash !== provenance.working_tree_hash
    ) {
      throw new Error('Refusing --resume: experiment configuration or source provenance differs from original manifest.');
    }
  } else {
    atomicWriteJson(manifestFile, {
      schema: 'pilah-ab-manifest-v3',
      experiment_id: experimentId,
      created_at: new Date().toISOString(),
      source_provenance: provenance,
      isolation: { user_plugin_modified: false, dangerous_permission_bypass: false, oracle_isolation: 'protected_fingerprint_not_os_isolated' },
      config: { conditions, repeats, timeout_seconds: timeoutSec, max_retries: maxRetries, max_retry_ms: maxRetryMs, model, effort }
    });
  }

  const completedKeys = new Set();
  for (const f of fs.readdirSync(attemptsDir).filter(x => x.endsWith('.json'))) {
    try {
      const rec = JSON.parse(fs.readFileSync(path.join(attemptsDir, f), 'utf8'));
      completedKeys.add(`${rec.task_id}:${rec.condition}:r${rec.repeat}`);
    } catch {}
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-ab-live-'));
  const baselineDir = path.join(tmpRoot, 'baseline-v1.4.1');
  let restoredOnce = false;
  const safeCleanup = () => {
    if (restoredOnce) return;
    restoredOnce = true;
    spawnSync('git', ['worktree', 'remove', baselineDir, '--force'], { cwd: ROOT, encoding: 'utf8' });
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  };
  const detachSignals = installSignalHandlers(() => safeCleanup());

  try {
    const wt = spawnSync('git', ['worktree', 'add', '--detach', baselineDir, OFFICIAL_BASELINE_SHA], { cwd: ROOT, encoding: 'utf8' });
    if (wt.status !== 0) throw new Error(`Failed to create ${OFFICIAL_BASELINE_REF} worktree: ` + wt.stderr);

    let experimentBlocked = false;
    for (let rep = 1; rep <= repeats; rep++) {
      for (const task of BENCHMARK_TASKS) {
        const order = rep % 2 === 1 ? conditions : [...conditions].reverse();
        const pairId = `${task.id}-r${rep}`;
        for (const condition of order) {
          const key = `${task.id}:${condition}:r${rep}`;
          if (completedKeys.has(key)) continue;

          const iso = createIsolatedBenchmarkEnv(tmpRoot, { condition, baselineDir, candidateDir: ROOT });
          const runId = `${pairId}-${condition}-${randomUUID().slice(0, 8)}`;
          const ws = path.join(tmpRoot, runId);
          createBenchmarkFixture(ws);
          const baselineHashes = snapshotFixtureHashes(ws);
          const isoEnvBase = { ...process.env, HOME: iso.home, USERPROFILE: iso.home, PILAH_DATA_DIR: iso.data_dir };
          spawnSync('node', [path.join(ROOT, 'scripts/pilah.mjs'), 'allow', ws], { env: isoEnvBase, encoding: 'utf8' });

          const extraEnv = condition === 'pilah-optimized'
            ? { PILAH_MODE: 'always-on', PILAH_COMPACT: '1', PILAH_AUTOFILTER: '1' }
            : condition === 'pilah-native-first'
              ? { PILAH_MODE: 'always-on', PILAH_COMPACT: '1', PILAH_AUTOFILTER: '0' }
              : {};

          const quotaBefore = captureQuotaSnapshotSafe();
          const retryHistory = [];
          let totalBackoffMs = 0;
          let finalAttempt = null;

          for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
            const startTs = new Date().toISOString();
            const t0 = performance.now();
            const proc = spawnSync('agy', [
              '-p', task.prompt, '--output-format', 'stream-json', '--mode', 'auto',
              '--model', model, '--effort', effort,
              '--print-timeout', `${timeoutSec}s`, '--disable-slash-commands'
            ], {
              cwd: ws,
              env: { ...isoEnvBase, ...extraEnv },
              encoding: 'utf8',
              timeout: (timeoutSec + 15) * 1000
            });
            const wallMs = Number((performance.now() - t0).toFixed(1));
            const endTs = new Date().toISOString();

            const stdoutRef = path.join('raw', `${runId}.a${attempt}.stdout.jsonl`);
            const stderrRef = path.join('raw', `${runId}.a${attempt}.stderr.log`);
            atomicWriteText(path.join(expDir, stdoutRef), proc.stdout || '');
            atomicWriteText(path.join(expDir, stderrRef), proc.stderr || '');

            let parsed = null, parseError = null;
            try { parsed = parseCapture(proc.stdout || '', { stderr: proc.stderr || '' }); } catch (e) { parseError = e.message; }
            const outcome = classifyRunOutcome({
              exitCode: proc.status,
              stdout: proc.stdout || '',
              stderr: proc.stderr || '',
              parsed,
              parseError,
              wallMs,
              timeoutMs: timeoutSec * 1000
            });

            retryHistory.push({
              attempt,
              start_ts: startTs,
              end_ts: endTs,
              wall_ms: wallMs,
              exit_code: proc.status,
              infra_classification: outcome.infra_classification,
              error_id: outcome.error_id,
              stdout_ref: stdoutRef,
              stderr_ref: stderrRef
            });
            finalAttempt = { proc, parsed, parseError, outcome, wallMs, startTs, endTs, attempt, stdoutRef, stderrRef };

            if (outcome.infra_success || !outcome.retryable || attempt > maxRetries) break;
            const waitMs = Math.max(computeBackoffMs(attempt), outcome.retry_after_ms || 0);
            if (totalBackoffMs + waitMs > maxRetryMs) break;
            totalBackoffMs += waitMs;
            await new Promise(r => setTimeout(r, waitMs));
          }

          const quotaAfter = captureQuotaSnapshotSafe();
          const quotaEff = (quotaBefore && quotaAfter)
            ? computeQuotaEfficiency({
              weeklyBefore: quotaBefore.weekly_remaining_pct,
              weeklyAfter: quotaAfter.weekly_remaining_pct,
              fiveHourBefore: quotaBefore.five_hour_remaining_pct,
              fiveHourAfter: quotaAfter.five_hour_remaining_pct,
              weeklyResetBefore: quotaBefore.weekly_reset_time,
              weeklyResetAfter: quotaAfter.weekly_reset_time,
              fiveHourResetBefore: quotaBefore.five_hour_reset_time,
              fiveHourResetAfter: quotaAfter.five_hour_reset_time
            })
            : null;
          const evCounts = countEvents(finalAttempt.proc.stdout || '');
          const acceptanceResult = finalAttempt.outcome.infra_success
            ? evaluateTaskAcceptance(task, ws, baselineHashes)
            : null;
          if (!finalAttempt.outcome.infra_success && ['provider_capacity', 'provider_quota', 'provider_rate_limit'].includes(finalAttempt.outcome.infra_classification)) {
            experimentBlocked = true;
          }

          atomicWriteJson(path.join(attemptsDir, `${runId}.json`), {
            schema: 'pilah-ab-attempt-v2',
            run_id: runId,
            pair_id: pairId,
            task_id: task.id,
            category: task.category,
            condition,
            repeat: rep,
            attempt: finalAttempt.attempt,
            source_provenance: provenance,
            model_config: { model, effort, timeout_seconds: timeoutSec },
            start_ts: finalAttempt.startTs,
            end_ts: finalAttempt.endTs,
            wall_ms: finalAttempt.wallMs,
            exit_code: finalAttempt.proc.status,
            stdout_ref: finalAttempt.stdoutRef,
            stderr_ref: finalAttempt.stderrRef,
            usage: finalAttempt.parsed?.usage || null,
            quota_before: quotaBefore,
            quota_after: quotaAfter,
            quota_delta: quotaEff ? { weekly: quotaEff.weekly_quota_delta, five_hour: quotaEff.five_hour_quota_delta } : null,
            duration_seconds: finalAttempt.parsed?.duration_seconds ?? null,
            tool_calls: finalAttempt.parsed?.tool_calls ?? evCounts.toolCalls,
            pilah_mcp_calls: evCounts.pilahMcpCalls,
            infra_classification: finalAttempt.outcome.infra_classification,
            error_id: finalAttempt.outcome.error_id,
            retry_history: retryHistory,
            evaluator_result: finalAttempt.parsed,
            acceptance_result: acceptanceResult
          });
          spawnSync('node', [path.join(ROOT, 'scripts/pilah.mjs'), 'revoke', ws], { env: isoEnvBase, encoding: 'utf8' });
          if (experimentBlocked) break;
        }
        if (experimentBlocked) break;
      }
      if (experimentBlocked) break;
    }

    const summary = summarizeExperiment(expDir);
    summary.experiment_status = experimentBlocked ? 'blocked' : 'completed';
    atomicWriteJson(path.join(expDir, 'summary.json'), summary);
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } finally {
    detachSignals();
    safeCleanup();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--dry-run')) {
    const out = runDryRunValidation({
      repeats: Number(argVal('--repeats', '5')) || 5,
      timeoutSec: Number(argVal('--timeout', '120')) || 120,
      model: argVal('--model', 'gemini-4-hydrogen-medium'),
      effort: argVal('--effort', 'medium'),
      conditions: argVal('--conditions', 'native,pilah-native-first,pilah-optimized').split(',').map(s => s.trim()).filter(Boolean)
    });
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    if (out.status !== 'passed') process.exitCode = 1;
  } else if (process.argv.includes('--summarize')) {
    const dir = argVal('--summarize', '');
    if (!dir) throw new Error('Usage: --summarize <experimentDir>');
    process.stdout.write(JSON.stringify(summarizeExperiment(path.resolve(dir)), null, 2) + '\n');
  } else {
    runLiveExperiment().catch(err => {
      console.error(err?.stack || err?.message || String(err));
      process.exitCode = 1;
    });
  }
}
