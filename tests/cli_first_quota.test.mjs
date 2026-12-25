import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Engine } from '../src/engine.mjs';
import { authorizeWorkspace, invalidateWorkspaceCache } from '../src/security.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';
import {
  QUOTA_EXPERIMENT_PROFILES,
  QUOTA_EXPERIMENT_TASKS,
  buildCounterbalancedSchedule,
  evaluateQuotaExperimentTrials,
} from '../benchmarks/quota-experiment-protocol.mjs';

const CLI = path.resolve('scripts/pilah.mjs');

function makeEnv(prefix) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const home = path.join(base, 'home');
  const data = path.join(base, 'data');
  const repo = path.join(base, 'repo');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"cli-first-fixture"}');
  fs.writeFileSync(path.join(repo, 'src', 'math.js'), 'export const add = (a, b) => a + b;\n');
  fs.writeFileSync(path.join(repo, 'src', 'app.js'), "import { add } from './math.js';\nexport const total = () => add(2, 3);\n");
  const env = { ...process.env, HOME: home, USERPROFILE: home, PILAH_DATA_DIR: data };
  delete env.PLUGIN_DATA;
  return {
    base, home, data, repo, env,
    runCli(...args) {
      return spawnSync(process.execPath, [CLI, ...args], { cwd: process.cwd(), env, encoding: 'utf8', timeout: 10000 });
    },
    cleanup() {
      fs.rmSync(base, { recursive: true, force: true });
    },
  };
}

test('CLI-first brief works end-to-end with zero MCP server, stays compact, reuses graph, and invalidates on edit', () => {
  const fx = makeEnv('pilah-cli-first-');
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  let engine;
  try {
    // Missing workspace exits 1 with usage error
    const missing = fx.runCli('brief');
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /Usage: pilah brief/);

    // Authorize workspace via CLI (no MCP)
    const allow = fx.runCli('allow', fx.repo);
    assert.equal(allow.status, 0, allow.stderr);

    // Prepare a linked task inside the same isolated store
    process.env.HOME = fx.home;
    process.env.USERPROFILE = fx.home;
    process.env.PILAH_DATA_DIR = fx.data;
    invalidateWorkspaceCache();
    engine = new Engine();
    const s = engine.sync(fx.repo);
    const taskId = engine.evidence({
      workspace: fx.repo,
      operation: 'task_start',
      task_summary: 'Verify CLI-first brief',
      conversation_id: 'conv-cli-first-1',
    }).task_id;
    const now = new Date().toISOString();
    engine.store.run('UPDATE task_checkpoints SET source_revision=? WHERE task_id=? AND sequence=1', s.revision, taskId);
    engine.store.run(
      'INSERT INTO acceptance_plans(id,workspace_id,revision_id,manifest_sha,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
      'plan-cf1', s.wsId, s.revision, 'sha-cf1', JSON.stringify([{ id: 'c1', description: 'add works', evidence_type: 'junit' }]), now
    );
    engine.store.run(
      'INSERT INTO task_acceptance_plans(plan_id,task_id,workspace_id,linked_at) VALUES(?,?,?,?)',
      'plan-cf1', taskId, s.wsId, now
    );
    engine.store.run(
      'INSERT INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
      'run-cf1', s.wsId, s.revision, 'pass', JSON.stringify([{ id: 'c1', status: 'passed' }]), now
    );
    engine.store.run(
      'INSERT INTO task_verification_links(workspace_id,task_id,checkpoint_sequence,plan_id,run_id,source_revision,created_at) VALUES(?,?,?,?,?,?,?)',
      s.wsId, taskId, 1, 'plan-cf1', 'run-cf1', s.revision, now
    );
    engine.close();
    engine = null;

    // 1. Single-call CLI brief (normal compact mode)
    const r1 = fx.runCli('brief', fx.repo, '--changed', 'src/math.js', '--query', 'add', '--task', taskId);
    assert.equal(r1.status, 0, r1.stderr);
    const b1 = JSON.parse(r1.stdout);
    assert.equal(b1.schema, 'pilah-cli-brief-v1');
    assert.equal(b1.execution_mode, 'cli_first_local');
    assert.equal(b1.mcp_required, false);
    assert.ok(b1.impact && b1.impact.affected_total >= 1);
    assert.ok(b1.impact.direct_importers['src/math.js']?.includes('src/app.js'));
    assert.ok(b1.context && b1.context.revision === b1.revision);
    assert.equal(b1.task_integrity.status, 'VERIFIED');
    assert.ok(Buffer.byteLength(r1.stdout, 'utf8') < 4096, 'Compact brief must stay bounded under 4 KiB');

    // Diagnostic mode returns fuller payload
    const rDiag = fx.runCli('brief', fx.repo, '--changed', 'src/math.js', '--query', 'add', '--task', taskId, '--diagnostic');
    assert.equal(rDiag.status, 0, rDiag.stderr);
    assert.ok(rDiag.stdout.length >= r1.stdout.length, 'Diagnostic output should be at least as detailed as compact');

    // 2. Empty brief returns explicit notice (no speculative summary)
    const rEmpty = fx.runCli('brief', fx.repo);
    assert.equal(rEmpty.status, 0, rEmpty.stderr);
    const bEmpty = JSON.parse(rEmpty.stdout);
    assert.equal(bEmpty.changed_files_total, 0);
    assert.equal(bEmpty.impact, null);
    assert.equal(bEmpty.context, null);
    assert.match(bEmpty.notice, /zero speculative summary/i);

    // 3. Editing source invalidates revision and turns stale VERIFIED into INCOMPLETE
    fs.writeFileSync(path.join(fx.repo, 'src', 'math.js'), 'export const add = (a, b) => a + b + 1;\n');
    const rStale = fx.runCli('brief', fx.repo, '--changed', 'src/math.js', '--task', taskId);
    assert.equal(rStale.status, 0, rStale.stderr);
    const bStale = JSON.parse(rStale.stdout);
    assert.notEqual(bStale.revision, b1.revision, 'Revision must change after source edit');
    assert.equal(bStale.task_integrity.status, 'INCOMPLETE', 'Stale run must never verify edited source');
    assert.equal(bStale.task_integrity.verification_scope.evidence_freshness, 'stale');

    // 4. Hook works cleanly with zero MCP server (and respects default on-demand)
    const hookOut = handleSessionHookEvent({
      hookEventName: 'SessionStart',
      conversationId: 'conv-cli-first-1',
      cwd: fx.repo,
      workspacePaths: [fx.repo],
    }, { baseDir: fx.data });
    assert.deepEqual(hookOut, {}, 'Fresh-install on-demand default emits no unsolicited SessionStart policy');
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fx.cleanup();
  }
});

test('CLI quota snapshot and compare separate official vs local metrics and protect account privacy', () => {
  const fx = makeEnv('pilah-quota-cli-');
  try {
    // Missing task_id argument fails cleanly
    const badCompare = fx.runCli('quota', 'compare');
    assert.equal(badCompare.status, 1);

    // Missing snapshots report official_quota_unavailable (never invent savings)
    const missing = fx.runCli('quota', 'compare', 'task-missing-99');
    assert.equal(missing.status, 0, missing.stderr);
    const missingObj = JSON.parse(missing.stdout);
    assert.equal(missingObj.official_quota_metrics.status, 'official_quota_unavailable');

    // Record before/after snapshots with AI credits and private account label
    const secretAccount = 'personal-secret-account@example.com';
    const snapBefore = fx.runCli(
      'quota', 'snapshot',
      '--task-id', 'task-q1',
      '--phase', 'before',
      '--account-label', secretAccount,
      '--tier', 'pro',
      '--model', 'Gemini 4 Neon (Pro)',
      '--effort', 'medium',
      '--weekly', '80.5',
      '--5h', '90.0',
      '--ai-credits', '12.5'
    );
    assert.equal(snapBefore.status, 0, snapBefore.stderr);

    const snapAfter = fx.runCli(
      'quota', 'snapshot',
      '--task-id', 'task-q1',
      '--phase', 'after',
      '--account-label', secretAccount,
      '--tier', 'pro',
      '--model', 'Gemini 4 Neon (Pro)',
      '--effort', 'medium',
      '--weekly', '79.5',
      '--5h', '87.5',
      '--ai-credits', '12.0',
      '--accepted-tasks', '1'
    );
    assert.equal(snapAfter.status, 0, snapAfter.stderr);

    const cmp = fx.runCli('quota', 'compare', 'task-q1');
    assert.equal(cmp.status, 0, cmp.stderr);
    const obj = JSON.parse(cmp.stdout);
    assert.equal(obj.schema, 'pilah-task-quota-comparison-v1');
    assert.equal(obj.official_quota_metrics.status, 'available');
    assert.equal(obj.official_quota_metrics.measurement_confidence, 'manual_user_reported');
    assert.equal(obj.official_quota_metrics.weekly_quota_delta, 1);
    assert.equal(obj.official_quota_metrics.five_hour_quota_delta, 2.5);
    assert.equal(obj.official_quota_metrics.ai_credits_delta, 0.5);

    // Privacy: raw account label must never be stored verbatim
    const rawTelemetry = fs.readFileSync(path.join(fx.data, 'quota-telemetry.json'), 'utf8');
    assert.ok(!rawTelemetry.includes(secretAccount), 'Account label must be hashed, never stored verbatim');

    // Invalid phase fails cleanly
    const badPhase = fx.runCli('quota', 'snapshot', '--task-id', 'task-q1', '--phase', 'middle');
    assert.equal(badPhase.status, 1);
  } finally {
    fx.cleanup();
  }
});

test('Quota experiment protocol covers 8 categories, both profiles, infra failure separation, and live approval gate', () => {
  assert.ok(QUOTA_EXPERIMENT_PROFILES.neon_pro_medium);
  assert.ok(QUOTA_EXPERIMENT_PROFILES.hydrogen_free_medium);
  assert.equal(QUOTA_EXPERIMENT_TASKS.length, 8);

  const p1 = buildCounterbalancedSchedule({ profileId: 'neon_pro_medium', repeats: 3, seed: 42 });
  const p2 = buildCounterbalancedSchedule({ profileId: 'neon_pro_medium', repeats: 3, seed: 42 });
  assert.deepEqual(p1, p2, 'Schedule must be deterministic for a fixed seed');
  assert.equal(p1.total_trials, 8 * 3 * 3);
  assert.equal(p1.live_execution_requires_approval, true);

  const hPlan = buildCounterbalancedSchedule({ profileId: 'hydrogen_free_medium', repeats: 2, seed: 7 });
  assert.equal(hPlan.total_trials, 8 * 2 * 3);
  assert.equal(hPlan.profile.plan_tier, 'free');

  // Refuse --run-live without --approve-live
  const refused = spawnSync(process.execPath, ['benchmarks/quota-experiment-protocol.mjs', '--run-live'], { encoding: 'utf8' });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--approve-live/);

  // Evaluation separates infra failures from task failures and reports missing official quota honestly
  const summaryMissing = evaluateQuotaExperimentTrials([
    { task_id: 'Q1_simple_single_file', repeat: 1, condition: 'native', infra_success: true, task_accepted: true, wall_ms: 1000, cli_invocations: 0 },
    { task_id: 'Q1_simple_single_file', repeat: 1, condition: 'pilah-cli-first', infra_success: false, task_accepted: false, wall_ms: 500 },
  ]);
  assert.equal(summaryMissing.status, 'official_quota_unavailable');
  assert.equal(summaryMissing.infra_failures, 1);
  assert.equal(summaryMissing.by_condition['pilah-cli-first'].task_failed, 0);
  assert.equal(summaryMissing.by_condition['pilah-cli-first'].infra_failures, 1);
});

test('Strict inline-only PreInvocation suppresses unindexed COMPLEX fallback, injects indexed impact inline, and routes unindexed CRITICAL to pilah brief', () => {
  const fx = makeEnv('pilah-inline-only-');
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PILAH_MODE: process.env.PILAH_MODE };
  let engine;
  try {
    process.env.HOME = fx.home;
    process.env.USERPROFILE = fx.home;
    process.env.PILAH_DATA_DIR = fx.data;
    process.env.PILAH_MODE = 'always-on';
    invalidateWorkspaceCache();
    authorizeWorkspace(fx.repo);

    // 1. Unindexed COMPLEX -> silent {} (zero cache-busting fallback, zero call_mcp_tool prompt)
    const unindexedComplex = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-io-1',
      invocationNum: 0,
      cwd: fx.repo,
      workspacePaths: [fx.repo],
      lastUserInput: 'refactor cross-module shared interface in src/math.js',
    }, { baseDir: fx.data });
    assert.deepEqual(unindexedComplex, {});

    // 2. Unindexed CRITICAL -> compact CLI-first guard pointing to pilah brief (never call_mcp_tool)
    const unindexedCritical = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-io-2',
      invocationNum: 0,
      cwd: fx.repo,
      workspacePaths: [fx.repo],
      lastUserInput: 'fix jwt authentication bypass in src/math.js',
    }, { baseDir: fx.data });
    assert.ok(Array.isArray(unindexedCritical.injectSteps));
    const critMsg = unindexedCritical.injectSteps[0].systemMessage.systemMessage;
    assert.match(critMsg, /\[PILAH:CRITICAL\]/);
    assert.match(critMsg, /pilah brief/);
    assert.doesNotMatch(critMsg, /call_mcp_tool/);

    // 3. Indexed COMPLEX with real consumers -> injects [PILAH:IMPACT] inline (0 MCP calls)
    engine = new Engine();
    engine.sync(fx.repo);
    engine.close();
    engine = null;
    const indexedComplex = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-io-3',
      invocationNum: 0,
      cwd: fx.repo,
      workspacePaths: [fx.repo],
      lastUserInput: 'refactor cross-module shared interface in src/math.js',
    }, { baseDir: fx.data });
    assert.ok(Array.isArray(indexedComplex.injectSteps));
    const impactMsg = indexedComplex.injectSteps[0].systemMessage.systemMessage;
    assert.match(impactMsg, /\[PILAH:IMPACT\]/);
    assert.match(impactMsg, /src\/app\.js/);
    assert.match(impactMsg, /0 pilah_impact MCP calls needed/);
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fx.cleanup();
  }
});
