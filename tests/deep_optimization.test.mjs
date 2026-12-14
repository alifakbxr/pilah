import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  filterToolOutput,
  detectOutputKind,
  saveRawOutputForRecovery,
  readRawOutputForRecovery
} from '../src/output-filter.mjs';
import { compressContextText, deduplicateContextFragments } from '../src/context-compressor.mjs';
import { classifyTaskComplexity, estimateSubagentTax, adviseOrchestration } from '../src/orchestration-advisor.mjs';
import { buildCompactContinuityPackage, verifyPostCompactState } from '../src/compact-continuity.mjs';
import { gatherContextIntelligence } from '../src/data-intelligence.mjs';
import { Store } from '../src/storage.mjs';
import { startTask, checkpointTask } from '../src/task-continuity.mjs';
import { runOptimizationSuite } from '../benchmarks/optimization-suite.mjs';

test('Output filter: command-aware detection and RTK-style Tee recovery', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-tee-test-'));
  try {
    assert.equal(detectOutputKind('', 'git log -n 5'), 'git_log');
    assert.equal(detectOutputKind('', 'ls -la'), 'file_listing');
    assert.equal(detectOutputKind('', 'npm ls'), 'package_meta');

    const rawJson = JSON.stringify({
      status: 'error',
      message: 'Validation failed on item 14',
      items: Array.from({ length: 25 }, (_, i) => ({ id: i, val: 'payload-' + i }))
    }, null, 2);

    const filtered = filterToolOutput(rawJson, { kind: 'json_output', teeDir: tmpDir });
    assert.equal(filtered.kind, 'json_output');
    assert.ok(filtered.output.includes('Validation failed on item 14'));
    assert.ok(filtered.output.includes('... (+19 items) ...'));
    assert.ok(filtered.recovery_id);

    const recovered = readRawOutputForRecovery(filtered.recovery_id, { teeDir: tmpDir });
    assert.equal(recovered, rawJson);

    assert.throws(() => readRawOutputForRecovery('../secret', { teeDir: tmpDir }), /Invalid raw output recovery ID/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Context compressor: preserves code blocks, inline code, paths, and security directives', () => {
  const raw = [
    '------------------------------------------',
    'Please note that in order to prevent issues, it is important to note that you must validate inputs.',
    '',
    'CRITICAL SECURITY RULE: NEVER expose API keys or bypass RLS policies.',
    '```js',
    'function   keepWhitespace(x)  {  return x + 1;  }',
    '```',
    'Basically run `npm run check` inside `/home/user/pilah` now.'
  ].join('\n');

  const res = compressContextText(raw, { level: 'dense' });
  assert.ok(res.compressed_chars < res.raw_chars);
  assert.ok(res.output.includes('CRITICAL SECURITY RULE: NEVER expose API keys or bypass RLS policies.'));
  assert.ok(res.output.includes('function   keepWhitespace(x)  {  return x + 1;  }'));
  assert.ok(res.output.includes('`npm run check`'));
  assert.ok(res.output.includes('`/home/user/pilah`'));
});

test('Context deduplication: replaces duplicate fragments across turns with SHA-256 refs', () => {
  const big = 'export const fn = () => {\n' + '  return 42;\n'.repeat(12) + '};';
  const res = deduplicateContextFragments([
    { id: 'src/a.mjs', range: '1-14', content: big },
    { id: 'src/a.mjs', range: '1-14', content: big }
  ]);
  assert.equal(res.deduplicated_count, 1);
  assert.equal(res.fragments[0].content, big);
  assert.match(res.fragments[1].content, /^\[Already in context: src\/a\.mjs:1-14 \(sha256:[0-9a-f]{8}\)\]$/);
  assert.ok(res.saved_pct > 30);
});

test('Orchestration advisor: classifies 5 tiers and blocks wasteful subagent spawn tax', () => {
  assert.equal(classifyTaskComplexity({}), 'SIMPLE');
  assert.equal(classifyTaskComplexity({ cross_file: true }), 'STANDARD');
  assert.equal(classifyTaskComplexity({ hard_reasoning: true }), 'COMPLEX');
  assert.equal(classifyTaskComplexity({ high_risk: true }), 'HIGH_RISK');
  assert.equal(classifyTaskComplexity({ workstreams: ['a', 'b'], dependencies: 'low', file_ownership: 'independent' }), 'PARALLELIZABLE');

  const badTax = estimateSubagentTax({ workerCount: 4, independent: false });
  assert.equal(badTax.worthwhile, false);
  assert.ok(badTax.subagent_tax_tokens > 0);
  assert.ok(badTax.tax_multiplier > 1.5);

  const goodTax = estimateSubagentTax({ workerCount: 2, independent: true });
  assert.equal(goodTax.worthwhile, true);

  const advice = adviseOrchestration({
    workstreams: ['module A', 'module B'],
    dependencies: 'high',
    file_ownership: 'shared',
    available_commands: ['/swarm', '@subagent'],
    tier: 'pro',
    surface: 'cli'
  });
  assert.equal(advice.recommended, 'single-agent');
  assert.equal(advice.subagent_tax.worthwhile, false);
});

test('Compact continuity & Antigravity Data Intelligence: builds budget package, verifies files, and rejects secrets', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-intel-test-'));
  const wsDir = path.join(tmpDir, 'ws');
  fs.mkdirSync(wsDir, { recursive: true });
  fs.writeFileSync(path.join(wsDir, 'AGENTS.md'), '# Rules\nKeep edits minimal.\n');
  fs.writeFileSync(path.join(wsDir, 'app.mjs'), 'export const ok = true;\n');

  const store = new Store(path.join(tmpDir, 'pilah.sqlite'));
  try {
    const wsId = store.register(wsDir);
    const task = startTask(store, wsId, { goal: 'Verify compact continuity invariants', phase: 'implementation' });
    checkpointTask(store, wsId, {
      taskId: task.task_id,
      expectedVersion: 1,
      decisions: ['Preserve exact paths'],
      completed: ['Initialized repo'],
      pending: ['Verify on disk'],
      nextAction: 'Check app.mjs'
    });

    const pkg = buildCompactContinuityPackage(store, wsId, {
      taskId: task.task_id,
      activeFiles: ['app.mjs', 'deleted.mjs']
    });
    assert.ok(pkg.rendered.includes('GOAL: Verify compact continuity invariants'));
    assert.ok(pkg.rendered.includes('Preserve exact paths'));

    const post = verifyPostCompactState(pkg, wsDir);
    assert.equal(post.verified, false);
    assert.deepEqual(post.verified_files, ['app.mjs']);
    assert.deepEqual(post.missing_files, ['deleted.mjs']);

    const intel = gatherContextIntelligence({
      store,
      workspaceId: wsId,
      workspaceRoot: wsDir,
      query: 'continuity',
      maxTokens: 800
    });
    assert.ok(intel.selected.length > 0);
    assert.ok(intel.estimated_tokens <= 800);
    assert.equal(intel.privacy_posture, 'read_only_local_metadata_and_workspace_verified_only');
  } finally {
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Benchmark suite runs cleanly with all quality invariants preserved', () => {
  const report = runOptimizationSuite();
  assert.equal(report.aggregate.all_invariants_preserved, true);
  assert.ok(report.aggregate.workload_count >= 12);
  assert.ok(report.aggregate.weighted_reduction_pct >= 70);
});

test('End-to-end runtime wiring: Engine + MCP + CLI + Visual QA + Loop Guard + Decisions snapshot', async () => {
  const { spawnSync, spawn } = await import('node:child_process');
  const { createInterface } = await import('node:readline');
  const { Engine } = await import('../src/engine.mjs');
  const { authorizeWorkspace, setAutoFilterMode, setCompactMode } = await import('../src/security.mjs');
  const { maybeBuildAutoFilterOverwrite } = await import('../scripts/hook.mjs');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-e2e-wire-'));
  const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PLUGIN_DATA: process.env.PLUGIN_DATA };
  const home = path.join(tmpRoot, 'home');
  const dataDir = path.join(tmpRoot, 'data');
  const ws = path.join(tmpRoot, 'repo');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.PILAH_DATA_DIR = dataDir;
  delete process.env.PLUGIN_DATA;

  try {
    const bigSrc = "import fs from 'node:fs';\nexport function longWorker(items) {\n" +
      Array.from({ length: 12 }, (_, i) => `  const item_${i} = items[${i}] || 'fallback-value-${i}';`).join('\n') +
      '\n  return items.length;\n}\n';
    fs.writeFileSync(path.join(ws, 'package.json'), '{"name":"e2e-wire"}');
    fs.writeFileSync(path.join(ws, 'src', 'worker.mjs'), bigSrc);
    fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# Project Rules\nKeep edits small.\n');
    fs.writeFileSync(path.join(ws, 'qa_report.json'), JSON.stringify({
      captures: [{ tag: 'home', viewport: '1440x900' }],
      contrastAudits: [{ tag: 'home', passed: false, regionCount: 2 }],
      pageErrors: [],
      allPassed: false
    }));

    authorizeWorkspace(ws);
    const engine = new Engine();
    try {
      const s = engine.sync(ws, { verifyIntegrity: true });

      // 1. Visual QA wiring in verify(assess_browser)
      const qa = engine.verify({ workspace: ws, operation: 'assess_browser', artifact: 'qa_report.json' });
      assert.equal(qa.schema, 'pilah-visual-qa-v1');
      assert.equal(qa.passed, false);
      assert.ok(qa.problem_codes.includes('wcag-contrast-failed'));

      // 2. Task context capture + compact continuity + verifyPostCompactState wiring
      const started = engine.evidence({ workspace: ws, operation: 'task_start', task_summary: 'Wire end-to-end runtime checks', conversation_id: 'conv-wire-1234' });
      engine.evidence({
        workspace: ws,
        operation: 'task_checkpoint',
        id: started.task_id,
        v1: 1,
        decisions: ['Wire decisions to MCP dashboard snapshot'],
        completed: ['Synced workspace'],
        pending_tests: ['npm test'],
        next_steps: ['Verify compact continuity']
      });
      engine.evidence({
        workspace: ws,
        operation: 'task_context_capture',
        id: started.task_id,
        v1: 2,
        paths: ['src/worker.mjs']
      });
      const cc = engine.context({ workspace: ws, action: 'compact_continuity' });
      assert.ok(cc.rendered.includes('Wire decisions to MCP dashboard snapshot'));
      assert.ok(cc.post_compact_verification);
      assert.equal(cc.post_compact_verification.verified, true);
      assert.deepEqual(cc.post_compact_verification.verified_files, ['src/worker.mjs']);

      // 3. detectToolCallLoop wired in task_loop_check
      const targetSha = 'a'.repeat(64);
      for (let i = 0; i < 5; i++) {
        engine.store.recordTaskActivity({
          workspaceId: s.wsId,
          conversationId: 'conv-wire-1234',
          kind: 'file_read',
          toolName: 'read_file',
          targetHash: targetSha,
          outcome: 'completed'
        });
      }
      const loopCheck = engine.evidence({ workspace: ws, operation: 'task_loop_check', id: started.task_id });
      assert.equal(loopCheck.tool_loop_guard.loop_detected, true);
      assert.equal(loopCheck.tool_loop_guard.loop_type, 'identical_tool_loop');

      // 4. Multi-slice deduplication wired in engine.context(slices)
      setCompactMode('off');
      const slicesRes = engine.context({
        workspace: ws,
        action: 'slices',
        queries: ['src/worker.mjs:1-14', 'src/worker.mjs:1-14']
      });
      assert.equal(slicesRes.deduplication.deduplicated_count, 1);
      assert.match(slicesRes.slices[1].content, /^\[Already in context: src\/worker\.mjs:1-14/);
    } finally {
      engine.close();
    }

    // 5. Hook autofilter passes --command & --tee on expanded safe commands
    setCompactMode('on');
    setAutoFilterMode('on');
    const overwrite = maybeBuildAutoFilterOverwrite({ toolCall: { name: 'run_command', args: { CommandLine: 'git log -n 10' } } });
    if (process.platform !== 'win32') {
      assert.ok(overwrite?.CommandLine?.includes('--tee'));
      assert.ok(overwrite?.CommandLine?.includes('--command'));
    }

    // 6. Real CLI subprocess smoke checks for --compress, --tee/--raw, and skeleton --distill
    const env = { ...process.env, HOME: home, USERPROFILE: home, PILAH_DATA_DIR: dataDir };
    const compressCli = spawnSync(process.execPath, ['scripts/pilah.mjs', 'filter', '--compress', '--level', 'dense', '--json'], {
      cwd: path.resolve('.'),
      env,
      input: 'Please note that in order to validate this, ALWAYS check `src/worker.mjs`.',
      encoding: 'utf8',
      timeout: 10000
    });
    assert.equal(compressCli.status, 0, compressCli.stderr);
    assert.ok(JSON.parse(compressCli.stdout).output.includes('ALWAYS check `src/worker.mjs`'));

    const teeCli = spawnSync(process.execPath, ['scripts/pilah.mjs', 'filter', '--command', 'node --test', '--tee', '--json'], {
      cwd: path.resolve('.'),
      env,
      input: Array.from({ length: 30 }, (_, i) => `✔ pass ${i}`).join('\n') + '\n✖ FAIL final\n',
      encoding: 'utf8',
      timeout: 10000
    });
    assert.equal(teeCli.status, 0, teeCli.stderr);
    const teeObj = JSON.parse(teeCli.stdout);
    assert.ok(teeObj.recovery_id);

    const rawCli = spawnSync(process.execPath, ['scripts/pilah.mjs', 'filter', '--raw', teeObj.recovery_id], {
      cwd: path.resolve('.'),
      env,
      encoding: 'utf8',
      timeout: 10000
    });
    assert.equal(rawCli.status, 0, rawCli.stderr);
    assert.ok(rawCli.stdout.includes('pass 29'));

    const bigTurnOutput = 'ok line\n'.repeat(25000);
    const maskCli = spawnSync(process.execPath, ['scripts/pilah.mjs', 'filter', '--mask-history'], {
      cwd: path.resolve('.'),
      env,
      input: JSON.stringify([
        { tool: 'read_file', output: 'ok line\n'.repeat(18000) },
        { tool: 'read_file', output: 'ok line\n'.repeat(18000) },
        { tool: 'read_file', output: bigTurnOutput },
        { tool: 'read_file', output: 'latest turn' }
      ]),
      encoding: 'utf8',
      timeout: 10000
    });
    assert.equal(maskCli.status, 0, maskCli.stderr);
    const maskOut = JSON.parse(maskCli.stdout);
    assert.equal(maskOut.maskedCount, 2);
    assert.equal(maskOut.turns[3].output, 'latest turn');

    const distillFixture = path.join(ws, 'src', 'sample-distill.mjs');
    fs.writeFileSync(
      distillFixture,
      `${Array.from({ length: 28 }, (_, i) => `export function fn${i}() {\n  const x = ${i};\n  return x;\n}`).join('\n')}\n`,
      'utf8'
    );
    const skelDistillCli = spawnSync(
      process.execPath,
      ['scripts/pilah.mjs', 'skeleton', '--distill', ws, 'src/sample-distill.mjs'],
      {
        cwd: path.resolve('.'),
        env,
        encoding: 'utf8',
        timeout: 10000
      }
    );
    assert.equal(skelDistillCli.status, 0, skelDistillCli.stderr);
    const skelDistillOut = JSON.parse(skelDistillCli.stdout);
    assert.equal(skelDistillOut.files[0].distilled.distilled, true);
    assert.ok(skelDistillOut.files[0].distilled.content.includes('body distilled'));

    const agentCli = spawnSync(process.execPath, [
      'scripts/pilah.mjs', 'managed-agent',
      '--id', 'pilah-verifier',
      '--description', 'Read-only verification sandbox agent',
      '--tools', 'code_execution,url_context',
      '--allowlist', 'api.github.com'
    ], {
      cwd: path.resolve('.'),
      env,
      encoding: 'utf8',
      timeout: 10000
    });
    assert.equal(agentCli.status, 0, agentCli.stderr);
    assert.match(agentCli.stdout, /id: "pilah-verifier"/);
    assert.match(agentCli.stdout, /- domain: "api\.github\.com"/);

    // 6b. Engine + ExtensionHost integration
    const { ExtensionHost } = await import('../src/extension-host.mjs');
    const host = new ExtensionHost();
    host.register({ id: 'audit-ext', version: '1.0.0', permissions: ['integrity_analyzer'] }, ctx => {
      ctx.addIntegrityAnalyzer(snap => ({ file_count: snap.file_count }));
    });
    const extEngine = new Engine({ extensionHost: host });
    try {
      const extSync = extEngine.sync(ws, { verifyIntegrity: true });
      assert.equal(extSync.extension_advisories[0].extension_id, 'audit-ext');
      assert.ok(extSync.extension_advisories[0].advisory.file_count >= 3);
    } finally {
      extEngine.close();
    }

    // 7. Live MCP stdio dashboard includes latest_checkpoint decisions & normalized model
    fs.writeFileSync(path.join(dataDir, 'active-session.json'), JSON.stringify({
      latest: { conversationId: 'conv-wire-1234', workspacePaths: [ws], modelName: 'gemini-4-hydrogen', updatedAt: new Date().toISOString() },
      byWorkspace: { [ws]: { conversationId: 'conv-wire-1234', updatedAt: new Date().toISOString() } }
    }));

    const mcpProc = spawn(process.execPath, ['src/mcp.mjs'], {
      cwd: path.resolve('.'),
      env,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    const rl = createInterface({ input: mcpProc.stdout });
    const pending = [];
    rl.on('line', l => { const fn = pending.shift(); if (fn) fn(JSON.parse(l)); });
    const rpc = req => new Promise((res, rej) => { pending.push(res); mcpProc.stdin.write(JSON.stringify(req) + '\n', e => { if (e) rej(e); }); });

    try {
      await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'audit', version: '1.0' } } });
      const htmlRes = await rpc({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'ui://pilah/app.html' } });
      const html = htmlRes.result.contents[0].text;
      assert.ok(html.includes('Wire decisions to MCP dashboard snapshot'), 'Dashboard snapshot must surface SQLite task checkpoint decisions');
      assert.ok(html.includes('identical_tool_loop'), 'Dashboard snapshot must surface live detectToolCallLoop status');
      assert.ok(html.includes('gemini-4-hydrogen'), 'Dashboard snapshot must surface active model profile');
      assert.ok(html.includes('"normalized":{"system"'), 'Dashboard snapshot must include dashboard-model normalized state');
    } finally {
      try { mcpProc.stdin.end(); } catch {}
      try { mcpProc.kill(); } catch {}
    }
  } finally {
    for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
