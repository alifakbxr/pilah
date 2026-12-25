import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine.mjs';
import { Store } from '../src/storage.mjs';
import { classifyTask, evaluateActivationDecision } from '../src/task-classifier.mjs';
import { extractTargetPathsFromPrompt, computeInlineHookImpact, formatInlineImpactMessage } from '../src/hook-impact.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';

function setupAuthorizedWorkspace(temp) {
  const ws = path.join(temp, 'proj');
  const data = path.join(temp, 'data');
  fs.mkdirSync(path.join(ws, 'src', 'core'), { recursive: true });
  fs.mkdirSync(path.join(ws, 'src', 'features'), { recursive: true });
  fs.mkdirSync(path.join(ws, 'tests'), { recursive: true });
  fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
  fs.writeFileSync(
    path.join(temp, '.config', 'pilah', 'settings.json'),
    JSON.stringify({ mode: 'always-on' })
  );
  fs.writeFileSync(
    path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'),
    JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws)] })
  );
  return { ws, data };
}

test('inline hook impact: delivers direct, barrel/transitive consumers and tests in 0 MCP turns', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-inline-imp-'));
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  try {
    const { ws, data } = setupAuthorizedWorkspace(temp);
    process.env.HOME = temp;
    process.env.USERPROFILE = temp;
    process.env.PILAH_DATA_DIR = data;

    // 3-hop chain with barrel re-export + leaf file + test
    fs.writeFileSync(path.join(ws, 'src', 'core', 'pricing.mjs'), 'export function computeTotal(x) { return x * 1.1; }\n');
    fs.writeFileSync(path.join(ws, 'src', 'core', 'index.mjs'), "export { computeTotal as calcBill } from './pricing.mjs';\n");
    fs.writeFileSync(path.join(ws, 'src', 'features', 'checkout.mjs'), "import { calcBill } from '../core/index.mjs';\nexport const runCheckout = (n) => calcBill(n);\n");
    fs.writeFileSync(path.join(ws, 'src', 'features', 'leaf.mjs'), 'export const VERSION = "1.0.0";\n');
    fs.writeFileSync(path.join(ws, 'tests', 'checkout.test.mjs'), "import { runCheckout } from '../src/features/checkout.mjs';\nconsole.log(runCheckout(10));\n");

    const store = new Store(data);
    const engine = new Engine({ store });
    try {
      engine.sync(ws);
    } finally {
      store.close();
    }

    // 1. Complex prompt referencing src/core/pricing.mjs -> injects precomputed inline impact!
    const res = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-inline-1',
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: 'Update shared interface in src/core/pricing.mjs and check barrel export consumers PRIVATE_CANARY_456',
    }, { baseDir: data });

    assert.ok(Array.isArray(res.injectSteps), 'Expected inline impact injection');
    const msg = res.injectSteps[0].systemMessage.systemMessage;
    assert.match(msg, /^\[PILAH:IMPACT\]/);
    assert.match(msg, /src\/core\/pricing\.mjs/);
    assert.match(msg, /src\/core\/index\.mjs/);
    assert.match(msg, /src\/features\/checkout\.mjs/);
    assert.match(msg, /tests\/checkout\.test\.mjs/);
    assert.match(msg, /0 pilah_impact MCP calls needed/);

    // 2. Repeat identical prompt -> deduplicated
    const resDup = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-inline-1',
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: 'Update shared interface in src/core/pricing.mjs and check barrel export consumers PRIVATE_CANARY_456',
    }, { baseDir: data });
    assert.deepEqual(resDup, {});

    // 3. Indexed isolated leaf file on COMPLEX prompt -> suppressed (0 noise!)
    const resLeaf = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-inline-2',
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: 'Check transitive blast radius for src/features/leaf.mjs',
    }, { baseDir: data });
    assert.deepEqual(resLeaf, {}, 'Indexed leaf file with 0 reverse importers must suppress COMPLEX hint');

    // 4. Indexed isolated leaf file on CRITICAL security prompt -> concise security reminder, never silently dropped
    const resLeafCrit = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-inline-3',
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: 'Update auth token validation in src/features/leaf.mjs',
    }, { baseDir: data });
    assert.ok(Array.isArray(resLeafCrit.injectSteps));
    assert.match(resLeafCrit.injectSteps[0].systemMessage.systemMessage, /\[PILAH:CRITICAL\]/);
    assert.match(resLeafCrit.injectSteps[0].systemMessage.systemMessage, /0 reverse importers/);

    // 5. Privacy check: raw prompt canary must never be persisted
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const p = path.join(dir, d.name);
      return d.isDirectory() ? walk(p) : [p];
    });
    for (const file of walk(data)) {
      if (file.endsWith('.json') || file.endsWith('.jsonl')) {
        assert.ok(!fs.readFileSync(file, 'utf8').includes('PRIVATE_CANARY_456'), `Canary leaked in ${file}`);
      }
    }
  } finally {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('passive hint suppression: generic complex keywords without concrete dependency risk stay silent', () => {
  const genericPrompts = [
    'Refactor the helper utilities for readability',
    'Audit the current module layout',
    'Run a benchmark comparison on the parser',
    'Upgrade local formatting scripts',
  ];
  for (const prompt of genericPrompts) {
    const cls = classifyTask({ userInput: prompt });
    const dec = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(dec.injectMessage, null, `Generic prompt should not inject passive hint: ${prompt}`);
    assert.equal(dec.action, 'native_only', prompt);
  }
});

test('extractTargetPathsFromPrompt: rejects path traversal, symlinks, ignored paths, and missing files', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-path-ext-'));
  try {
    const ws = path.join(temp, 'ws');
    const outside = path.join(temp, 'secret.mjs');
    fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(ws, 'src', 'valid.mjs'), 'export const a = 1;\n');
    fs.writeFileSync(path.join(ws, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;\n');
    fs.writeFileSync(outside, 'export const secret = true;\n');
    fs.symlinkSync(outside, path.join(ws, 'src', 'link.mjs'));

    const prompt = 'Check ../secret.mjs, src/link.mjs, node_modules/pkg/index.js, src/missing.mjs, and ./src/valid.mjs';
    const extracted = extractTargetPathsFromPrompt(prompt, ws);
    assert.deepEqual(extracted, ['src/valid.mjs']);

    const empty = computeInlineHookImpact({ workspaceRoot: ws, baseDir: path.join(temp, 'nodir'), userInput: 'no paths here' });
    assert.equal(empty.status, 'no_targets');
    assert.equal(formatInlineImpactMessage(empty), null);

    // Symlinked parent directory must also be rejected
    const linkedDir = path.join(temp, 'outside_dir');
    fs.mkdirSync(linkedDir, { recursive: true });
    fs.writeFileSync(path.join(linkedDir, 'inner.mjs'), 'export const x = 1;\n');
    fs.symlinkSync(linkedDir, path.join(ws, 'src', 'linked_dir'));
    assert.deepEqual(extractTargetPathsFromPrompt('Check src/linked_dir/inner.mjs', ws), []);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('inline hook impact: handles Windows paths, Unicode filenames, root files, circular deps, stale index, and corrupted/missing DB safely', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-edge-imp-'));
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  try {
    const { ws, data } = setupAuthorizedWorkspace(temp);
    process.env.HOME = temp;
    process.env.USERPROFILE = temp;
    process.env.PILAH_DATA_DIR = data;

    // Root file + Unicode filename + circular dependency
    fs.writeFileSync(path.join(ws, 'index.mjs'), "import { harga } from './src/core/hargä.mjs';\nexport const main = () => harga(1);\n");
    fs.writeFileSync(path.join(ws, 'src', 'core', 'hargä.mjs'), "import { helper } from './cycle.mjs';\nexport const harga = (n) => helper(n);\n");
    fs.writeFileSync(path.join(ws, 'src', 'core', 'cycle.mjs'), "import { harga } from './hargä.mjs';\nexport const helper = (n) => n > 0 ? harga(0) : 1;\n");

    // 1. Missing SQLite DB must NOT auto-create pilah.sqlite
    const noDbRes = computeInlineHookImpact({
      workspaceRoot: ws,
      baseDir: data,
      userInput: 'Check shared interface in index.mjs and src\\core\\hargä.mjs',
    });
    assert.equal(noDbRes.status, 'no_index');
    assert.deepEqual(noDbRes.targets, ['index.mjs', 'src/core/hargä.mjs']);
    assert.equal(fs.existsSync(path.join(data, 'pilah.sqlite')), false, 'Missing DB must never be auto-created');

    // 2. Index workspace, verify circular dependency terminates cleanly
    const store = new Store(data);
    const engine = new Engine({ store });
    try {
      engine.sync(ws);
    } finally {
      store.close();
    }

    const circRes = computeInlineHookImpact({
      workspaceRoot: ws,
      baseDir: data,
      userInput: 'Check shared interface in src\\core\\hargä.mjs',
    });
    assert.equal(circRes.status, 'ok');
    assert.equal(circRes.stale, false);
    assert.ok(circRes.directImporters.includes('index.mjs'));
    assert.ok(circRes.directImporters.includes('src/core/cycle.mjs'));

    // 3. Modify target on disk without re-indexing -> stale_index=true flagged
    fs.appendFileSync(path.join(ws, 'src', 'core', 'hargä.mjs'), '// modified without sync\n');
    const staleRes = computeInlineHookImpact({
      workspaceRoot: ws,
      baseDir: data,
      userInput: 'Check shared interface in src/core/hargä.mjs',
    });
    assert.equal(staleRes.status, 'ok');
    assert.equal(staleRes.stale, true);
    assert.match(formatInlineImpactMessage(staleRes), /stale_index=true/);

    // 4. Missing host fields (no lastUserInput, no changedFiles) -> fail-safe {}
    const missingHostRes = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-missing-host',
      cwd: ws,
      workspacePaths: [ws],
    }, { baseDir: data });
    assert.deepEqual(missingHostRes, {});

    // 5. Corrupted SQLite DB -> fail-safe error status, hook does not crash
    fs.writeFileSync(path.join(data, 'pilah.sqlite'), 'NOT_A_VALID_SQLITE_DB');
    const corruptRes = computeInlineHookImpact({
      workspaceRoot: ws,
      baseDir: data,
      userInput: 'Check shared interface in index.mjs',
    });
    assert.equal(corruptRes.status, 'error');
    const hookCorruptRes = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-corrupt',
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: 'Check shared interface in index.mjs',
    }, { baseDir: data });
    assert.deepEqual(hookCorruptRes, {}, 'Corrupted DB fails safe silently for non-critical COMPLEX without injecting MCP fallback');
  } finally {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('fast-path hooks do not load node:sqlite in clean subprocess', async () => {
  const { spawnSync } = await import('node:child_process');
  const ws = path.resolve('.');
  const checks = [
    ['scripts/pre-invocation-hook.mjs', { hookEventName: 'PreInvocation', conversationId: 'fp-1', cwd: ws, workspacePaths: [ws], lastUserInput: 'Fix typo in README.md' }],
    ['scripts/session-hook.mjs', { hookEventName: 'SessionStart', conversationId: 'fp-2', cwd: ws, workspacePaths: [ws] }],
    ['scripts/pre-tool-hook.mjs', { hookEventName: 'PreToolUse', conversationId: 'fp-3', toolName: 'run_command', toolCall: { name: 'run_command', args: { command: 'npm test' } } }],
  ];
  for (const [script, payload] of checks) {
    const code = `
      process.on("exit", () => {
        const hasSqlite = process.moduleLoadList.some(m => m.includes("sqlite"));
        process.stderr.write(JSON.stringify({ hasSqlite }) + "\\n");
      });
      await import("./${script}");
    `;
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
      cwd: ws,
      input: JSON.stringify(payload),
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, res.stderr);
    const lastLine = res.stderr.trim().split('\n').at(-1);
    assert.deepEqual(JSON.parse(lastLine), { hasSqlite: false }, `${script} must not load node:sqlite on fast path`);
  }
});

test('fast-path PreInvocation skips allowlist/settings reads and steady-state writeRuntimeStatus avoids O(N) session dir rescans', async () => {
  const { writeRuntimeStatus } = await import('../src/hook-status.mjs');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-opt-reg-'));
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  try {
    const ws = path.join(temp, 'ws');
    const data = path.join(temp, 'data');
    fs.mkdirSync(ws, { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    const allowFile = path.join(temp, '.config', 'pilah', 'allowed-workspaces.json');
    fs.writeFileSync(allowFile, JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws)] }));
    process.env.HOME = temp;
    process.env.USERPROFILE = temp;
    process.env.PILAH_DATA_DIR = data;

    // Seed 52 runtime sessions to trigger MAX_SESSIONS boundary
    for (let i = 0; i < 52; i++) {
      writeRuntimeStatus(data, { state: 'Idle', conversationId: `seed-${i}`, workspaceRoot: ws });
    }

    // Updating an existing session must NOT readdir/scan all 52 files
    const origReaddir = fs.readdirSync;
    let readdirCount = 0;
    fs.readdirSync = (...a) => { readdirCount++; return origReaddir(...a); };
    try {
      writeRuntimeStatus(data, { state: 'Waiting', conversationId: 'seed-51', workspaceRoot: ws });
    } finally {
      fs.readdirSync = origReaddir;
    }
    assert.equal(readdirCount, 0, 'Steady-state existing session update must not scan runtime-sessions dir');

    // Routine PreInvocation must not read allowed-workspaces.json
    const origRead = fs.readFileSync;
    let allowReads = 0;
    fs.readFileSync = (p, ...a) => {
      if (String(p) === allowFile) allowReads++;
      return origRead(p, ...a);
    };
    try {
      const out = handleSessionHookEvent({
        hookEventName: 'PreInvocation',
        conversationId: 'seed-51',
        cwd: ws,
        workspacePaths: [ws],
        lastUserInput: 'Fix typo in README.md',
      }, { baseDir: data });
      assert.deepEqual(out, {});
    } finally {
      fs.readFileSync = origRead;
    }
    assert.equal(allowReads, 0, 'Routine PreInvocation must skip allowlist read');
  } finally {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
