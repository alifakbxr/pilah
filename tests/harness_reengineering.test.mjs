import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { classifyTask } from '../src/task-classifier.mjs';
import { assembleContext, clearContextAssemblyCache } from '../src/context-assembly.mjs';
import { Engine } from '../src/engine.mjs';
import { STATUS_APP_URI, STATUS_APP_MIME, renderStatusAppHtml, buildStatusSnapshot } from '../src/mcp-status-app.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';
import { readRuntimeStatus } from '../src/hook-status.mjs';
import { computeQuotaEfficiency, readQuotaTelemetry, recordQuotaSnapshot } from '../src/quota-telemetry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function spawnMcp(envExtra = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-reeng-mcp-'));
  const proc = spawn(process.execPath, [path.join(ROOT, 'src', 'mcp.mjs')], {
    cwd: ROOT,
    env: { ...process.env, HOME: temp, PILAH_DATA_DIR: path.join(temp, 'data'), ...envExtra },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  proc.stdout.on('data', (chunk) => {
    buf += String(chunk);
    for (;;) {
      const nl = buf.indexOf('\n');
      if (nl === -1) break;
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const res = pending.get(msg.id);
      if (res) {
        pending.delete(msg.id);
        res(msg);
      }
    }
  });
  const ask = (req) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MCP timeout for ' + req.method)), 5000);
    pending.set(req.id, (msg) => { clearTimeout(timer); resolve(msg); });
    proc.stdin.write(JSON.stringify(req) + '\n');
  });
  const close = async () => {
    proc.stdin.end();
    await new Promise((r) => proc.once('exit', r));
    fs.rmSync(temp, { recursive: true, force: true });
  };
  return { temp, ask, close };
}

test('classifyTask classifies complexity deterministically without storing prompts', () => {
  assert.equal(classifyTask({}).complexity, 'UNKNOWN');
  assert.equal(classifyTask({ userInput: 'where is parseConfig' }).complexity, 'TRIVIAL');
  assert.equal(classifyTask({ userInput: 'rename variable', changedFiles: ['src/a.js'] }).complexity, 'SIMPLE');
  assert.equal(classifyTask({ userInput: 'fix login bug in handler', changedFiles: ['src/a.js', 'src/b.js'] }).complexity, 'MEDIUM');
  assert.equal(classifyTask({ userInput: 'refactor cross-module context pipeline', changedFiles: ['a', 'b', 'c', 'd'] }).complexity, 'COMPLEX');
  assert.equal(classifyTask({ userInput: 'database migration & auth token security audit' }).complexity, 'CRITICAL');
});

test('assembleContext orders priorities, enforces budget, and invalidates cache on revision change', () => {
  clearContextAssemblyCache();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-assemble-'));
  const work = path.join(temp, 'proj');
  const dataDir = path.join(temp, 'data');
  const cfgDir = path.join(temp, '.config', 'pilah');
  const prevHome = process.env.HOME;
  const prevData = process.env.PILAH_DATA_DIR;
  try {
    fs.mkdirSync(path.join(work, 'src'), { recursive: true });
    fs.mkdirSync(cfgDir, { recursive: true });
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"proj"}');
    fs.writeFileSync(path.join(work, 'src', 'dep.js'), 'export const dep = 1;\n');
    fs.writeFileSync(path.join(work, 'src', 'app.js'), 'import { dep } from "./dep.js";\nexport function run() { return dep; }\n');
    fs.writeFileSync(path.join(cfgDir, 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(work)] }));

    process.env.HOME = temp;
    process.env.PILAH_DATA_DIR = dataDir;
    const engine = new Engine(dataDir);

    const first = assembleContext(engine, { workspace: work, task: 'fix run bug', changed: ['src/app.js'], budgetTokens: 1500 });
    assert.equal(first.cache_hit, false);
    assert.equal(first.classification.complexity, 'MEDIUM');
    assert.ok(first.files.some((f) => f.path === 'src/app.js' && f.role === 'changed_file'));

    const second = assembleContext(engine, { workspace: work, task: 'fix run bug', changed: ['src/app.js'], budgetTokens: 1500 });
    assert.equal(second.cache_hit, true);

    fs.writeFileSync(path.join(work, 'src', 'app.js'), 'import { dep } from "./dep.js";\nexport function run() { return dep + 2; }\n');
    const third = assembleContext(engine, { workspace: work, task: 'fix run bug', changed: ['src/app.js'], budgetTokens: 1500 });
    assert.equal(third.cache_hit, false);
  } finally {
    process.env.HOME = prevHome;
    process.env.PILAH_DATA_DIR = prevData;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('MCP inline status app renders safe CSP HTML and updates runtime status via tools/call', async () => {
  const html = renderStatusAppHtml(buildStatusSnapshot({
    runtime: { state: 'Analyzing', activity: 'Check <script>alert(1)</script>', complexity: 'MEDIUM', duration_ms: 42 },
    workspaceAuthorized: true,
  }));
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(Buffer.byteLength(html, 'utf8') < 8192);

  const { temp, ask, close } = spawnMcp();
  try {
    const work = path.join(temp, 'proj');
    fs.mkdirSync(path.join(work, 'src'), { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"proj"}');
    fs.writeFileSync(path.join(work, 'src', 'index.js'), 'export const ok = true;\n');
    fs.writeFileSync(path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(work)] }));

    const init = await ask({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    });
    assert.equal(init.result.protocolVersion, '2025-11-25');

    const call = await ask({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'pilah_context', arguments: { workspace: work, action: 'assemble', query: 'fix bug' } },
    });
    assert.equal(call.result.isError, false);
    assert.equal(call.result.structuredContent?.workspace, 'Authorized');
    assert.equal(call.result.structuredContent?.context, 'Prepared');

    const status = readRuntimeStatus(path.join(temp, 'data'));
    assert.ok(status, 'tools/call must persist runtime status to engine.store.base');
    assert.equal(status.source, 'mcp:tools/call');
    assert.equal(status.complexity, 'MEDIUM');

    const res = await ask({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: STATUS_APP_URI } });
    assert.equal(res.result.contents[0].mimeType, STATUS_APP_MIME);
    assert.ok(res.result.contents[0].text.includes('PILAH · WAITING'));
  } finally {
    await close();
  }
});

test('PreInvocation hook persists task complexity without storing raw prompts', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-hook-cls-'));
  try {
    const secretPrompt = 'refactor cross-module auth pipeline SECRET_PROMPT_TEXT_DO_NOT_SAVE';
    handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-cls-1',
      cwd: temp,
      prompt: secretPrompt,
    }, { baseDir: temp });
    const status = readRuntimeStatus(temp, { conversationId: 'conv-cls-1' });
    assert.equal(status?.complexity, 'CRITICAL');
    assert.ok(!JSON.stringify(status).includes('SECRET_PROMPT_TEXT_DO_NOT_SAVE'));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('quota telemetry detects reset windows and refuses to overwrite corrupted files', () => {
  const eff = computeQuotaEfficiency({
    weeklyBefore: 4.73,
    weeklyAfter: 100,
    fiveHourBefore: 20,
    fiveHourAfter: 100,
    weeklyResetBefore: '2026-12-14T00:00:00Z',
    weeklyResetAfter: '2026-12-21T00:00:00Z',
    acceptedTasks: 2,
  });
  assert.equal(eff.weekly_quota_delta, 'RESET');
  assert.equal(eff.five_hour_quota_delta, 'RESET');
  assert.equal(eff.quota_per_accepted_task, null);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-quota-corrupt-'));
  try {
    fs.writeFileSync(path.join(temp, 'quota-telemetry.json'), '{bad json');
    const read = readQuotaTelemetry(temp);
    assert.equal(read.status, 'corrupted');
    assert.throws(() => recordQuotaSnapshot(temp, { weeklyRemainingPct: 10 }), /Refusing to overwrite corrupted/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('hooks.json registers Stop lifecycle handler', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks.json'), 'utf8'));
  const stopHooks = hooks['pilah-session-telemetry']?.Stop;
  assert.ok(Array.isArray(stopHooks) && stopHooks.length > 0, 'Stop hook must be registered in hooks.json');
});
