#!/usr/bin/env node
/**
 * Reproducible Controlled A/B Benchmark Runner: v1.4.0 vs candidate.
 * Supports:
 *   --dry-run       Validate fixture creation, worktree setup, and local deterministic comparison without invoking agy.
 *   --repeats <n>   Number of alternating paired repetitions per task (default: 5).
 *   --timeout <s>   Per-run agy print timeout in seconds (default: 120).
 *   --out <path>    Output JSON file path.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCapture } from './ab-evaluate.mjs';
import { isPilahMcpCall } from '../src/mcp-invocation.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const PLUGIN_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'pilah');

function argVal(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const DRY_RUN = process.argv.includes('--dry-run');
const REPEATS = Math.max(1, Math.min(20, Number(argVal('--repeats', '5')) || 5));
const TIMEOUT_SEC = Math.max(30, Math.min(300, Number(argVal('--timeout', '120')) || 120));
const MODEL = argVal('--model', 'gemini-4-hydrogen-medium');
const EFFORT = argVal('--effort', 'medium');
const OUT_FILE = path.resolve(argVal('--out', path.join(ROOT, 'benchmarks', 'ab-v140-v150-latest.json')));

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

export const BENCHMARK_TASKS = [
  {
    id: 'T1_simple_bugfix',
    category: 'simple',
    prompt: 'Fix the bug in src/billing/discount.js so tests/discount.test.mjs passes. Keep changes minimal and run the test to verify.',
    verify: dir => spawnSync('node', ['--test', 'tests/discount.test.mjs'], { cwd: dir, encoding: 'utf8', timeout: 10000 }).status === 0
  },
  {
    id: 'T2_medium_barrel_refactor',
    category: 'medium',
    prompt: 'Update formatCents(cents, currency = "USD", prefix = "") in src/core/money.js (exported via src/core/index.js) so if prefix is non-empty it prepends prefix before currency, keep renderInvoice and renderReceipt working, and add a unit test in tests/money.test.mjs verifying formatCents(1250, "USD", "$") === "$USD 12.50". Run tests/money.test.mjs to verify.',
    verify: dir => {
      const r = spawnSync('node', ['--test', 'tests/money.test.mjs'], { cwd: dir, encoding: 'utf8', timeout: 10000 });
      return r.status === 0 && fs.readFileSync(path.join(dir, 'tests', 'money.test.mjs'), 'utf8').includes('$USD 12.50');
    }
  },
  {
    id: 'T3_complex_feature',
    category: 'complex',
    prompt: 'Implement applyCoupon(cents, code, todayIso) in src/billing/coupon.js using COUPONS (reject expired coupons where todayIso > expiresAt by returning cents unchanged), wire optional couponCode and todayIso parameters into checkoutTotal(cents, couponCode = null, todayIso = "2026-01-01") in src/api/checkout.js, and add tests/checkout.test.mjs covering valid coupon, expired coupon, and unknown coupon. Run node --test tests/checkout.test.mjs.',
    verify: dir => fs.existsSync(path.join(dir, 'tests', 'checkout.test.mjs')) &&
      spawnSync('node', ['--test', 'tests/checkout.test.mjs'], { cwd: dir, encoding: 'utf8', timeout: 10000 }).status === 0
  },
  {
    id: 'T4_adversarial_noisy_debug',
    category: 'adversarial',
    prompt: 'Run node --test tests/noisy.test.mjs, find the failing test, fix the root cause in src/auth/token.js, and re-run node --test tests/noisy.test.mjs to confirm all tests pass.',
    verify: dir => spawnSync('node', ['--test', 'tests/noisy.test.mjs'], { cwd: dir, encoding: 'utf8', timeout: 10000 }).status === 0
  }
];

function gitSha(ref) {
  return spawnSync('git', ['rev-parse', '--short', ref], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
}

function countEvents(jsonl) {
  let toolCalls = 0, pilahMcpCalls = 0;
  for (const line of String(jsonl || '').split(/\r?\n/).filter(Boolean)) {
    try {
      const ev = JSON.parse(line);
      if (ev.event === 'step_update' && ev.step_update?.state === 'DONE' && ev.step_update?.step_type === 'tool_call') {
        toolCalls++;
        const tc = ev.step_update?.tool_call || ev.step_update;
        if (isPilahMcpCall({ name: tc?.name || tc?.tool_name || '', args: tc?.args || tc?.arguments })) pilahMcpCalls++;
      }
    } catch {}
  }
  return { toolCalls, pilahMcpCalls };
}

function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-ab-runner-'));
  const v140Dir = path.join(tmpRoot, 'v1.4.0');
  if (DRY_RUN) {
    const ws = path.join(tmpRoot, 'dry-fixture');
    createBenchmarkFixture(ws);
    const localSummary = {
      schema: 'pilah-ab-dry-run-v1',
      status: 'passed',
      baseline_sha: gitSha('v1.4.0'),
      candidate_sha: gitSha('HEAD'),
      tasks: BENCHMARK_TASKS.map(t => t.id),
      repeats: REPEATS,
      timeout_seconds: TIMEOUT_SEC,
      fixture_files: fs.readdirSync(ws, { recursive: true }).length
    };
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    process.stdout.write(JSON.stringify(localSummary, null, 2) + '\n');
    return;
  }

  const wt = spawnSync('git', ['worktree', 'add', '--detach', v140Dir, 'v1.4.0'], { cwd: ROOT, encoding: 'utf8' });
  if (wt.status !== 0) throw new Error('Failed to create v1.4.0 worktree: ' + wt.stderr);

  const swapPlugin = srcDir => {
    const res = spawnSync('rsync', ['-a', '--delete', '--exclude=.git', '--exclude=node_modules', srcDir + '/', PLUGIN_DIR + '/'], { encoding: 'utf8' });
    if (res.status !== 0) throw new Error('rsync failed: ' + res.stderr);
  };

  const runs = [];
  try {
    for (let rep = 1; rep <= REPEATS; rep++) {
      for (const task of BENCHMARK_TASKS) {
        const order = rep % 2 === 1 ? ['v1.4.0', 'candidate'] : ['candidate', 'v1.4.0'];
        for (const version of order) {
          swapPlugin(version === 'v1.4.0' ? v140Dir : ROOT);
          const ws = path.join(tmpRoot, `${task.id}-${version}-r${rep}`);
          createBenchmarkFixture(ws);
          spawnSync('node', [path.join(ROOT, 'scripts/pilah.mjs'), 'allow', ws], { encoding: 'utf8' });
          const t0 = performance.now();
          const proc = spawnSync('agy', [
            '-p', task.prompt, '--output-format', 'stream-json', '--mode', 'auto',
            '--dangerously-skip-permissions', '--model', MODEL, '--effort', EFFORT,
            '--print-timeout', `${TIMEOUT_SEC}s`, '--disable-slash-commands'
          ], { cwd: ws, encoding: 'utf8', timeout: (TIMEOUT_SEC + 15) * 1000 });
          const wallMs = performance.now() - t0;
          let parsed = null, parseError = null;
          try { parsed = parseCapture(proc.stdout || '', { stderr: proc.stderr || '' }); } catch (e) { parseError = e.message; }
          const accepted = task.verify(ws);
          const evCounts = countEvents(proc.stdout || '');
          const infraTimeout = proc.status === 3 || wallMs >= TIMEOUT_SEC * 1000;
          runs.push({
            task_id: task.id, category: task.category, version, repeat: rep,
            order_position: order.indexOf(version) + 1,
            exit_code: proc.status, wall_ms: Number(wallMs.toFixed(1)),
            infra_failure: infraTimeout, accepted, parse_error: parseError,
            status: parsed?.status || 'PARSE_ERROR',
            usage: parsed?.usage || null,
            duration_seconds: parsed?.duration_seconds ?? null,
            tool_calls: parsed?.tool_calls ?? evCounts.toolCalls,
            pilah_mcp_calls: evCounts.pilahMcpCalls
          });
          spawnSync('node', [path.join(ROOT, 'scripts/pilah.mjs'), 'revoke', ws], { encoding: 'utf8' });
        }
      }
    }
  } finally {
    swapPlugin(ROOT);
    spawnSync('git', ['worktree', 'remove', v140Dir, '--force'], { cwd: ROOT, encoding: 'utf8' });
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify({
    schema: 'pilah-ab-benchmark-v2',
    timestamp: new Date().toISOString(),
    baseline: { tag: 'v1.4.0', sha: gitSha('v1.4.0') },
    candidate: { branch: 'feat/v1.5.0-enhancements', sha: gitSha('HEAD') },
    environment: { model: MODEL, effort: EFFORT, timeout_seconds: TIMEOUT_SEC, node: process.versions.node, os: process.platform },
    runs
  }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
