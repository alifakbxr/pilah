import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine.mjs';
import { authorizeWorkspace, setAutoFilterMode, setCompactMode } from '../src/security.mjs';
import { maybeBuildAutoFilterOverwrite } from '../scripts/hook.mjs';
import { filterToolOutput, detectOutputKind } from '../src/output-filter.mjs';
import { selectAdaptiveStrategy } from '../src/adaptive-strategy.mjs';
import { assessTaskIntegrity } from '../src/integrity-verifier.mjs';
import { ExtensionHost } from '../src/extension-host.mjs';

function makeIsolatedEnv() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-harness-test-'));
  const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PLUGIN_DATA: process.env.PLUGIN_DATA };
  process.env.HOME = base;
  process.env.USERPROFILE = base;
  process.env.PILAH_DATA_DIR = path.join(base, 'data');
  delete process.env.PLUGIN_DATA;
  return {
    base,
    cleanup() {
      for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
      fs.rmSync(base, { recursive: true, force: true });
    }
  };
}

test('incremental graph patch produces identical nodes/edges to full rebuild on single-file edit', () => {
  const env = makeIsolatedEnv();
  try {
    const work = path.join(env.base, 'repo');
    fs.mkdirSync(path.join(work, 'src'), { recursive: true });
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"demo","scripts":{"test":"node --test"}}');
    fs.writeFileSync(path.join(work, 'src', 'a.js'), 'export function alpha(){return 1}\n');
    fs.writeFileSync(path.join(work, 'src', 'b.js'), "import {alpha} from './a.js';\nexport function beta(){return alpha()+1}\n");
    fs.writeFileSync(path.join(work, 'src', 'c.js'), "import {beta} from './b.js';\nexport function gamma(){return beta()+1}\n");
    const past = new Date(Date.now() - 5000);
    for (const f of ['src/a.js', 'src/b.js', 'src/c.js']) fs.utimesSync(path.join(work, f), past, past);

    authorizeWorkspace(work);
    const e = new Engine();
    try {
      const first = e.sync(work);
      assert.equal(first.scan_stats.incremental_rebuild, false);

      // Edit only src/b.js: rename beta -> betaV2 and drop import of a.js
      fs.writeFileSync(path.join(work, 'src', 'b.js'), 'export function betaV2(){return 42}\n');
      const inc = e.sync(work);
      assert.equal(inc.scan_stats.incremental_rebuild, true);
      assert.equal(inc.scan_stats.parsed_files, 1);

      const incNodes = e.store.all('SELECT id,kind,label,file_path,line,basis FROM nodes WHERE workspace_id=? ORDER BY id', inc.wsId);
      const incEdges = e.store.all('SELECT id,source,target,kind,basis,state,source_file FROM edges WHERE workspace_id=? ORDER BY id', inc.wsId);

      assert.ok(incNodes.some(n => n.label === 'betaV2' && n.file_path === 'src/b.js'));
      assert.ok(!incNodes.some(n => n.label === 'beta' && n.file_path === 'src/b.js'));
      assert.ok(!incEdges.some(ed => ed.source === 'file:src/b.js' && ed.target === 'file:src/a.js' && ed.kind === 'IMPORTS'));

      // Compare against a fresh full rebuild
      const full = e.sync(work, { verifyIntegrity: true });
      const fullNodes = e.store.all('SELECT id,kind,label,file_path,line,basis FROM nodes WHERE workspace_id=? ORDER BY id', full.wsId);
      const fullEdges = e.store.all('SELECT id,source,target,kind,basis,state,source_file FROM edges WHERE workspace_id=? ORDER BY id', full.wsId);
      assert.deepEqual(incNodes, fullNodes);
      assert.deepEqual(incEdges, fullEdges);

      // Adding a new file falls back cleanly to full rebuild
      fs.writeFileSync(path.join(work, 'src', 'd.js'), "import {betaV2} from './b.js';\nexport function delta(){return betaV2()}\n");
      const added = e.sync(work);
      assert.equal(added.scan_stats.incremental_rebuild, false);
      assert.ok(e.store.all('SELECT id FROM nodes WHERE workspace_id=? AND file_path=?', added.wsId, 'src/d.js').length > 0);
    } finally {
      e.close();
    }
  } finally {
    env.cleanup();
  }
});

test('filterToolOutput compresses verbose test/build/diff/search logs while preserving 100% of errors', () => {
  const passing = Array.from({ length: 120 }, (_, i) => `✔ test case #${i + 1} passed (0.5ms)`).join('\n');
  const testLog = `${passing}\n✖ payment refund fails on negative amount\n  AssertionError: Expected 400 to equal 200\n    at Object.refund (src/pay.js:42:11)\nℹ tests 121\nℹ pass 120\nℹ fail 1\n`;
  assert.equal(detectOutputKind(testLog), 'test_output');
  const res = filterToolOutput(testLog, { maxLines: 40 });
  assert.equal(res.kind, 'test_output');
  assert.ok(res.stats.saved_pct > 75, `expected >75% savings, got ${res.stats.saved_pct}%`);
  assert.ok(res.output.includes('payment refund fails on negative amount'));
  assert.ok(res.output.includes('AssertionError: Expected 400 to equal 200'));
  assert.ok(res.output.includes('src/pay.js:42:11'));
  assert.ok(res.output.includes('ℹ fail 1'));

  const searchRaw = Array.from({ length: 30 }, (_, i) => `src/engine.mjs:${i + 10}: const value = ${i};`).join('\n');
  const searchRes = filterToolOutput(searchRaw, { kind: 'search_output' });
  assert.ok(searchRes.output.includes('src/engine.mjs (30 matches)'));
  assert.ok(searchRes.stats.saved_pct > 50);

  const diffRaw = [
    'diff --git a/src/a.js b/src/a.js',
    '--- a/src/a.js',
    '+++ b/src/a.js',
    '@@ -1,20 +1,20 @@',
    ...Array.from({ length: 15 }, (_, i) => ` const unchanged${i} = ${i};`),
    '-const oldVal = 1;',
    '+const newVal = 2;'
  ].join('\n');
  const diffRes = filterToolOutput(diffRaw);
  assert.equal(diffRes.kind, 'git_diff');
  assert.ok(diffRes.output.includes('-const oldVal = 1;'));
  assert.ok(diffRes.output.includes('+const newVal = 2;'));
  assert.ok(diffRes.output.includes('unchanged context lines'));
});

test('selectAdaptiveStrategy adapts tier, budget, and topology to complexity, risk, and repo size', () => {
  const small = selectAdaptiveStrategy({ task: 'Fix typo in button label', repoFiles: 20, affectedFiles: 1, scopeKnown: true });
  assert.equal(small.tier, 'small');
  assert.equal(small.approval_required, false);
  assert.equal(small.recommended_budget_tokens, 1200);

  const large = selectAdaptiveStrategy({ task: 'Cross-file architecture refactor across modules', repoFiles: 600, affectedFiles: 14, scopeKnown: false });
  assert.equal(large.tier, 'large');
  assert.equal(large.approval_required, true);
  assert.ok(large.role_topology.includes('checker'));

  const highRisk = selectAdaptiveStrategy({ task: 'Update auth permission check for tenant billing', repoFiles: 40, affectedFiles: 2, scopeKnown: true });
  assert.equal(highRisk.tier, 'high_risk');
  assert.equal(highRisk.approval_required, true);
  assert.ok(highRisk.role_topology.includes('human_approval'));
});

test('assessTaskIntegrity computes deterministic verdicts and isolates optional local AI analyzer', () => {
  const env = makeIsolatedEnv();
  try {
    const work = path.join(env.base, 'repo');
    fs.mkdirSync(work, { recursive: true });
    fs.writeFileSync(path.join(work, 'index.js'), 'export const x = 1;\n');
    authorizeWorkspace(work);
    const e = new Engine();
    try {
      const s = e.sync(work);
      const started = e.evidence({ workspace: work, operation: 'task_start', task_summary: 'Verify integrity', conversation_id: 'conv-int-1' });
      const taskId = started.task_id;

      // No runs yet -> INCOMPLETE
      const initial = assessTaskIntegrity(e.store, s.wsId, { taskId });
      assert.equal(initial.status, 'INCOMPLETE');
      assert.equal(initial.optional_local_ai.enabled, false);

      // Unlinked workspace-level passing run MUST NOT verify the task
      const nowIso = new Date().toISOString();
      e.store.run('INSERT INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
        'run-unlinked', s.wsId, s.revision, 'pass', '[{"id":"c1","status":"passed"}]', nowIso);
      const unlinked = assessTaskIntegrity(e.store, s.wsId, { taskId, currentRevision: s.revision });
      assert.equal(unlinked.status, 'INCOMPLETE');

      // Bind checkpoint revision + acceptance plan + task_verification_links -> VERIFIED (even if optional local AI throws)
      e.store.run('UPDATE task_checkpoints SET source_revision=? WHERE task_id=? AND sequence=1', s.revision, taskId);
      e.store.run('INSERT INTO acceptance_plans(id,workspace_id,revision_id,manifest_sha,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
        'plan-1', s.wsId, s.revision, 'sha-1', JSON.stringify([{ id: 'c1', description: 'unit test passes', evidence_type: 'junit' }]), nowIso);
      e.store.run('INSERT INTO task_acceptance_plans(plan_id,task_id,workspace_id,linked_at) VALUES(?,?,?,?)',
        'plan-1', taskId, s.wsId, nowIso);
      e.store.run('INSERT INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
        'run-1', s.wsId, s.revision, 'pass', JSON.stringify([{ id: 'c1', status: 'passed' }]), nowIso);
      e.store.run('INSERT INTO task_verification_links(workspace_id,task_id,checkpoint_sequence,plan_id,run_id,source_revision,created_at) VALUES(?,?,?,?,?,?,?)',
        s.wsId, taskId, 1, 'plan-1', 'run-1', s.revision, nowIso);

      const verified = assessTaskIntegrity(e.store, s.wsId, {
        taskId,
        currentRevision: s.revision,
        localAiAnalyzer: () => { throw new Error('local model unavailable'); }
      });
      assert.equal(verified.status, 'VERIFIED');
      assert.equal(verified.optional_local_ai.status, 'isolated_error');
      assert.equal(verified.human_review_required, false);
      assert.equal(verified.verification_scope.independent_attestation, 'none');

      // Record unverified file write AFTER passing run -> INCOMPLETE
      const later = new Date(Date.now() + 2000).toISOString();
      e.store.run('INSERT INTO task_activity(workspace_id,task_id,conversation_id,checkpoint_sequence,kind,tool_name,target_hash,outcome,error_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        s.wsId, taskId, 'conv-int-1', 1, 'file_write', 'edit_file', 'hash-a', 'completed', null, later);
      const afterWrite = assessTaskIntegrity(e.store, s.wsId, { taskId, currentRevision: s.revision });
      assert.equal(afterWrite.status, 'INCOMPLETE');
      assert.equal(afterWrite.deterministic_evidence.unverified_writes_after_last_run, true);
    } finally {
      e.close();
    }
  } finally {
    env.cleanup();
  }
});

test('ExtensionHost enforces permissions, reversible dispose, and error isolation', () => {
  const host = new ExtensionHost();
  assert.throws(() => host.register({ id: 'bad_ext', version: '1.0.0', permissions: [] }, ctx => {
    ctx.addOutputFilter(x => x);
  }), /lacks required permission/);

  host.register({ id: 'good-filter', version: '1.0.0', permissions: ['output_filter'] }, ctx => {
    ctx.addOutputFilter(text => text.replace('SECRET', '[REDACTED]'));
  });
  host.register({ id: 'faulty-filter', version: '1.0.0', permissions: ['output_filter'] }, ctx => {
    ctx.addOutputFilter(() => { throw new Error('boom'); });
  });

  const out = host.runOutputFilters('token SECRET ok');
  assert.equal(out, 'token [REDACTED] ok');
  assert.equal(host.recentErrors().length, 1);
  assert.equal(host.recentErrors()[0].extension_id, 'faulty-filter');

  assert.equal(host.dispose('good-filter'), true);
  assert.equal(host.runOutputFilters('token SECRET ok'), 'token SECRET ok');
  assert.equal(host.list().length, 1);
});

test('pilah_impact returns exact direct_importers and batch_query returns symbol signatures + text_matches', () => {
  const env = makeIsolatedEnv();
  try {
    const work = path.join(env.base, 'repo');
    fs.mkdirSync(path.join(work, 'src'), { recursive: true });
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"demo"}');
    fs.writeFileSync(path.join(work, 'src', 'core.js'), 'export function buildPlan() { return { special_flag_xyz: true }; }\n');
    fs.writeFileSync(path.join(work, 'src', 'caller.js'), "import { buildPlan } from './core.js';\nexport function run() { return buildPlan(); }\n");
    fs.writeFileSync(path.join(work, 'src', 'deep.js'), "import { run } from './caller.js';\nexport const out = run();\n");
    authorizeWorkspace(work);
    const e = new Engine();
    try {
      const imp = e.impact({ workspace: work, changed: ['src/core.js'] });
      assert.deepEqual(imp.direct_importers['src/core.js'], ['src/caller.js']);

      const batch = e.context({ workspace: work, action: 'batch_query', queries: ['buildPlan', 'special_flag_xyz'] });
      const sym = batch.nodes.find(n => n.label === 'buildPlan');
      assert.ok(sym?.signature?.includes('export function buildPlan'));
      const fieldRes = batch.results.find(r => r.query === 'special_flag_xyz');
      assert.ok(fieldRes?.text_matches?.some(m => m.file === 'src/core.js' && m.text.includes('special_flag_xyz')));
    } finally {
      e.close();
    }
  } finally {
    env.cleanup();
  }
});

test('barrel-aware impact reports both direct barrel and barrel_consumers', () => {
  const env = makeIsolatedEnv();
  try {
    const work = path.join(env.base, 'repo');
    fs.mkdirSync(path.join(work, 'src', 'core'), { recursive: true });
    fs.mkdirSync(path.join(work, 'src', 'app'), { recursive: true });
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"barrel-demo"}');
    fs.writeFileSync(path.join(work, 'src', 'core', 'math.ts'), 'export function add(a: number, b: number) { return a + b; }\n');
    fs.writeFileSync(path.join(work, 'src', 'core', 'index.ts'), "export { add } from './math';\n");
    fs.writeFileSync(path.join(work, 'src', 'app', 'cart.ts'), "import { add } from '../core';\nexport const total = add(1, 2);\n");
    authorizeWorkspace(work);
    const e = new Engine();
    try {
      const imp = e.impact({ workspace: work, changed: ['src/core/math.ts'] });
      assert.deepEqual(imp.direct_importers['src/core/math.ts'], ['src/core/index.ts']);
      assert.deepEqual(imp.barrel_consumers['src/core/math.ts'], ['src/app/cart.ts']);
    } finally {
      e.close();
    }
  } finally {
    env.cleanup();
  }
});

test('PreToolUse autofilter is off by default, wraps safe noisy commands when opted in, and rejects metacharacters', () => {
  const env = makeIsolatedEnv();
  try {
    const payload = { toolCall: { name: 'run_command', args: { CommandLine: 'npm test' } } };
    assert.equal(maybeBuildAutoFilterOverwrite(payload), null);

    setCompactMode('on');
    setAutoFilterMode('on');
    const wrapped = maybeBuildAutoFilterOverwrite(payload);
    if (process.platform !== 'win32') {
      assert.ok(wrapped?.CommandLine?.includes('filter --kind auto'));
      assert.ok(wrapped.CommandLine.includes('set -o pipefail'));
    }

    const unsafe = { toolCall: { name: 'run_command', args: { CommandLine: 'npm test && rm -rf /tmp/x' } } };
    assert.equal(maybeBuildAutoFilterOverwrite(unsafe), null);

    setAutoFilterMode('off');
    assert.equal(maybeBuildAutoFilterOverwrite(payload), null);
  } finally {
    env.cleanup();
  }
});


