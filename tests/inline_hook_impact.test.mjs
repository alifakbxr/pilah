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
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
