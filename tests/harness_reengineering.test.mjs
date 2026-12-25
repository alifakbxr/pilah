import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { classifyTask, normalizeHookUserInput, buildActivationPolicy } from '../src/task-classifier.mjs';
import { assembleContext, clearContextAssemblyCache } from '../src/context-assembly.mjs';
import { Engine } from '../src/engine.mjs';
import { STATUS_APP_URI, STATUS_APP_MIME, renderStatusAppHtml, buildStatusSnapshot } from '../src/mcp-status-app.mjs';
import { handleSessionHookEvent, recordActiveSession } from '../src/hook-session.mjs';
import { maskToolOutputHistory } from '../src/output-filter.mjs';
import { handleHookEvent } from '../scripts/hook.mjs';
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
    try {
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
      engine.close();
    }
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
  assert.ok(html.includes("ui/initialize") && html.includes("ui/notifications/initialized"));
  assert.ok(html.includes("ui/notifications/size-changed"));
  assert.ok(html.includes("ev.source!==window.parent"));
  assert.ok(html.includes("d.jsonrpc!=='2.0'"));
  assert.ok(html.includes("k.startsWith('--')"));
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

test('normalizeHookUserInput enforces documented lastUserInput precedence and handles edge cases (#194)', () => {
  assert.deepEqual(
    normalizeHookUserInput({ lastUserInput: 'audit auth migration', prompt: 'hello' }),
    { status: 'present', field: 'lastUserInput', text: 'audit auth migration' }
  );
  assert.deepEqual(
    normalizeHookUserInput({ lastUserInput: '   ', prompt: 'fallback must not override empty documented field' }),
    { status: 'empty', field: 'lastUserInput', text: '' }
  );
  assert.deepEqual(
    normalizeHookUserInput({ lastUserInput: null, prompt: 'ignored' }),
    { status: 'missing', field: 'lastUserInput', text: '' }
  );
  assert.deepEqual(
    normalizeHookUserInput({ lastUserInput: 12345 }),
    { status: 'malformed', field: 'lastUserInput', text: '' }
  );
  assert.deepEqual(
    normalizeHookUserInput({ prompt: 'legacy prompt works when lastUserInput absent' }),
    { status: 'present', field: 'prompt', text: 'legacy prompt works when lastUserInput absent' }
  );
  assert.deepEqual(
    normalizeHookUserInput({ userInput: 'legacy userInput' }),
    { status: 'present', field: 'userInput', text: 'legacy userInput' }
  );
  assert.deepEqual(normalizeHookUserInput({}), { status: 'missing', field: null, text: '' });
  assert.deepEqual(normalizeHookUserInput(null), { status: 'malformed', field: null, text: '' });
});

test('PreInvocation reads documented lastUserInput without leaking raw prompt to disk (#194)', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-last-user-input-'));
  try {
    const sentinel = 'SENSITIVE_TOKEN_NEVER_PERSIST_194';
    const sanitizedAntigravityPayload = {
      hookEventName: 'PreInvocation',
      conversationId: 'conv-agy-194',
      cwd: temp,
      workspacePaths: [temp],
      modelName: 'gemini-4-hydrogen-medium',
      invocationNum: 1,
      initialNumSteps: 0,
      lastUserInput: `security auth review for ${sentinel}`,
    };
    handleHookEvent(sanitizedAntigravityPayload, { baseDir: temp });
    const status = readRuntimeStatus(temp, { conversationId: 'conv-agy-194' });
    assert.equal(status?.complexity, 'CRITICAL');
    assert.equal(status?.source, 'hook:PreInvocation');

    // Empty lastUserInput must stay UNKNOWN even if legacy prompt is set
    handleHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-agy-empty',
      cwd: temp,
      lastUserInput: '',
      prompt: 'security auth review',
    }, { baseDir: temp });
    assert.equal(readRuntimeStatus(temp, { conversationId: 'conv-agy-empty' })?.complexity, 'UNKNOWN');

    // Verify no file written under temp contains the raw prompt sentinel
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else assert.ok(!fs.readFileSync(full, 'utf8').includes(sentinel), `Raw prompt leaked into ${full}`);
      }
    };
    walk(temp);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('classifyTask keeps documentation-only and non-coding prompts lightweight (#194)', () => {
  const nonCoding = classifyTask({ userInput: 'thank you!' });
  assert.equal(nonCoding.complexity, 'TRIVIAL');
  assert.equal(nonCoding.category, 'non_coding');
  assert.equal(nonCoding.recommended_pipeline, 'native_minimal');

  const docs = classifyTask({ userInput: 'update README documentation' });
  assert.equal(docs.complexity, 'SIMPLE');
  assert.equal(docs.category, 'documentation');
  assert.equal(docs.recommended_pipeline, 'local_fast');

  const securityDocs = classifyTask({ userInput: 'update auth token security policy in README' });
  assert.equal(securityDocs.complexity, 'CRITICAL');
  assert.equal(securityDocs.category, 'security');
});

test('MCP status snapshot distinguishes refreshed, stale, unavailable, and error states without cross-workspace leak (#195)', async () => {
  const unavail = buildStatusSnapshot({ runtime: null, workspaceAuthorized: false });
  assert.equal(unavail.state, 'Unknown');
  assert.equal(unavail.runtime, 'Unavailable');
  assert.equal(unavail.snapshot_status, 'Unavailable');

  const stale = buildStatusSnapshot({
    runtime: { state: 'Degraded', activity: 'Stale active state demoted after 5m inactivity', is_stale: true, updated_at: '2026-12-01T00:00:00Z' },
    workspaceAuthorized: true,
  });
  assert.equal(stale.is_stale, true);
  assert.match(stale.snapshot_status, /Stale snapshot/);
  const staleHtml = renderStatusAppHtml(stale);
  assert.ok(staleHtml.includes('Stale snapshot'));
  assert.ok(staleHtml.includes('2026-12-01T00:00:00Z'));

  const { temp, ask, close } = spawnMcp();
  try {
    const ws1 = path.join(temp, 'ws1');
    const ws2 = path.join(temp, 'ws2');
    fs.mkdirSync(ws1, { recursive: true });
    fs.mkdirSync(ws2, { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    fs.writeFileSync(path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws1)] }));

    // Record session for ws1
    handleSessionHookEvent({ hookEventName: 'SessionStart', conversationId: 'conv-ws1', workspacePaths: [ws1], cwd: ws1 }, { baseDir: path.join(temp, 'data') });

    await ask({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } } });

    // resources/templates/list must succeed cleanly
    const templates = await ask({ jsonrpc: '2.0', id: 2, method: 'resources/templates/list', params: {} });
    assert.deepEqual(templates.result.resourceTemplates, []);

    // Calling tool on unauthorized ws2 must transition runtime status to Error without overwriting conv-ws1
    const errCall = await ask({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'pilah_context', arguments: { workspace: ws2, action: 'inspect' } },
    });
    assert.equal(errCall.result.isError, true);
    assert.equal(errCall.result.structuredContent?.state, 'Error');
    assert.equal(errCall.result.structuredContent?.workspace, 'Unauthorized');

    // conv-ws1 remains Enabled (not polluted by ws2 error)
    const ws1Status = readRuntimeStatus(path.join(temp, 'data'), { conversationId: 'conv-ws1' });
    assert.equal(ws1Status?.state, 'Enabled');
  } finally {
    await close();
  }
});

test('PreInvocation wires task-aware activation policy with deduplication and fail-closed authorization', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-act-pol-'));
  const ws = path.join(temp, 'proj');
  const data = path.join(temp, 'data');
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PILAH_MODE: process.env.PILAH_MODE };
  try {
    fs.mkdirSync(ws, { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    fs.writeFileSync(path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws)] }));
    process.env.HOME = temp;
    process.env.USERPROFILE = temp;
    process.env.PILAH_DATA_DIR = data;
    process.env.PILAH_MODE = 'always-on';

    // Simple task -> no injection
    const simpleOut = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-act-1', cwd: ws, workspacePaths: [ws],
      lastUserInput: 'fix typo in README'
    }, { baseDir: data });
    assert.deepEqual(simpleOut, {});

    // Unindexed COMPLEX task without inline graph data stays silent (strict inline-only gate)
    const complexPayload = {
      hookEventName: 'PreInvocation', conversationId: 'conv-act-1', cwd: ws, workspacePaths: [ws],
      lastUserInput: 'refactor cross-module shared money interface across all consumers'
    };
    const firstComplex = handleSessionHookEvent(complexPayload, { baseDir: data });
    assert.deepEqual(firstComplex, {});

    // Unindexed CRITICAL task injects compact CLI-first guard once and deduplicates on repeat
    const criticalPayload = {
      hookEventName: 'PreInvocation', conversationId: 'conv-act-1', cwd: ws, workspacePaths: [ws],
      lastUserInput: 'security auth migration audit'
    };
    const firstCritical = handleSessionHookEvent(criticalPayload, { baseDir: data });
    assert.ok(Array.isArray(firstCritical.injectSteps));
    assert.match(firstCritical.injectSteps[0].systemMessage.systemMessage, /pilah brief/);
    assert.doesNotMatch(firstCritical.injectSteps[0].systemMessage.systemMessage, /call_mcp_tool/);
    const secondCritical = handleSessionHookEvent(criticalPayload, { baseDir: data });
    assert.deepEqual(secondCritical, {});

    // Unauthorized workspace -> fail closed (no injection even for CRITICAL)
    const unauthWs = path.join(temp, 'unauth');
    fs.mkdirSync(unauthWs, { recursive: true });
    const unauthOut = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-act-2', cwd: unauthWs, workspacePaths: [unauthWs],
      lastUserInput: 'security auth migration audit'
    }, { baseDir: data });
    assert.deepEqual(unauthOut, {});
    assert.equal(buildActivationPolicy({ complexity: 'CRITICAL' }, { mode: 'on-demand', workspaceAuthorized: true }).injectMessage, null);
  } finally {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('compact pilah_impact deduplicates node fields, omits empty boilerplate, and caches per revision', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-imp-opt-'));
  const prevHome = process.env.HOME;
  const prevData = process.env.PILAH_DATA_DIR;
  try {
    const work = path.join(temp, 'proj');
    fs.mkdirSync(path.join(work, 'src'), { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"proj"}');
    fs.writeFileSync(path.join(work, 'src', 'core.js'), 'export const v = 1;\n');
    fs.writeFileSync(path.join(work, 'src', 'consumer.js'), 'import { v } from "./core.js";\nexport const out = v + 1;\n');
    fs.writeFileSync(path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(work)] }));
    process.env.HOME = temp;
    process.env.PILAH_DATA_DIR = path.join(temp, 'data');

    const engine = new Engine();
    try {
      const first = engine.impact({ workspace: work, changed: ['src/core.js'] });
      assert.equal(first.compact, true);
      assert.ok(first.affected.some((n) => n.path === 'src/consumer.js'));
      assert.equal(first.affected[0].id, undefined);
      assert.equal(first.affected[0].label, undefined);
      assert.equal(first.entry_point_review, undefined);
      assert.equal(first.barrel_consumers, undefined);
      assert.ok(engine._impactCache.size >= 1);

      const second = engine.impact({ workspace: work, changed: ['src/core.js'] });
      assert.deepEqual(second, first);

      // Mutating a file changes revision and bypasses stale cache
      fs.writeFileSync(path.join(work, 'src', 'core.js'), 'export const v = 2;\n');
      const third = engine.impact({ workspace: work, changed: ['src/core.js'] });
      assert.notEqual(third.revision, first.revision);
    } finally {
      engine.close();
    }
  } finally {
    process.env.HOME = prevHome;
    process.env.PILAH_DATA_DIR = prevData;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('recordActiveSession debounces identical rapid writes while flushing on event change', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-sess-debounce-'));
  try {
    const ws = path.join(temp, 'ws');
    fs.mkdirSync(ws, { recursive: true });
    const basePayload = { hookEventName: 'PreInvocation', conversationId: 'conv-deb-1', cwd: ws, workspacePaths: [ws], invocationNum: 1 };
    recordActiveSession(basePayload, temp);
    const file = path.join(temp, 'active-session.json');
    const first = JSON.parse(fs.readFileSync(file, 'utf8'));

    recordActiveSession(basePayload, temp);
    const second = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(second.updatedAt, first.updatedAt);

    recordActiveSession({ ...basePayload, hookEventName: 'PostInvocation' }, temp);
    const third = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(third.latest.lastHookEvent, 'PostInvocation');
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('maskToolOutputHistory caps older exempt retrieval outputs beyond maxExemptBytes while keeping errors and latest turn', () => {
  const bigChunk = 'const line = 1;\n'.repeat(2500); // ~40 KB
  const turns = [
    { tool: 'read_file', output: bigChunk },
    { tool: 'read_file', output: 'TypeError: cannot read property x\n' + bigChunk },
    { tool: 'read_file', output: bigChunk },
    { tool: 'run_command', output: 'ok' },
  ];
  const res = maskToolOutputHistory(turns, {
    protectionThresholdTokens: 5000,
    minPrunableTokens: 1000,
    maxExemptBytes: 45 * 1024,
  });
  assert.equal(res.maskedCount, 1);
  assert.match(res.turns[0].output, /^\[tool_output_masked: read_file/);
  assert.ok(res.turns[1].output.includes('TypeError:'), 'error-bearing turn must remain unmasked');
  assert.equal(res.turns[2].output, bigChunk, 'recent exempt retrieval within cap must remain unmasked');
  assert.equal(res.turns[3].output, 'ok', 'latest turn must remain unmasked');
});
