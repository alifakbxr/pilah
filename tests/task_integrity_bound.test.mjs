import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine.mjs';
import { assessTaskIntegrity } from '../src/integrity-verifier.mjs';
import { authorizeWorkspace, invalidateWorkspaceCache } from '../src/security.mjs';

function withWorkspace(fn) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-p0-integrity-'));
  const home = path.join(base, 'home');
  const data = path.join(base, 'data');
  const repo = path.join(base, 'repo');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(repo, { recursive: true });
  fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"integrity-fixture"}');
  fs.writeFileSync(path.join(repo, 'app.js'), 'export const add = (a, b) => a + b;\n');
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  let engine;
  try {
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.PILAH_DATA_DIR = data;
    invalidateWorkspaceCache();
    authorizeWorkspace(repo);
    engine = new Engine();
    const synced = engine.sync(repo);
    return fn({ engine, store: engine.store, wsId: synced.wsId, rev: synced.revision, repo });
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fs.rmSync(base, { recursive: true, force: true });
  }
}

function linkValidRun(store, { wsId, taskId, seq = 1, planId, runId, rev, verdict = 'pass', criteria = [{ id: 'c1', description: 'unit test', evidence_type: 'junit' }], bindPlan = true, createdAt = new Date().toISOString() }) {
  store.run('UPDATE task_checkpoints SET source_revision=? WHERE task_id=? AND sequence=?', rev, taskId, seq);
  store.run(
    'INSERT OR REPLACE INTO acceptance_plans(id,workspace_id,revision_id,manifest_sha,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
    planId, wsId, rev, 'sha-' + planId, JSON.stringify(criteria), createdAt
  );
  if (bindPlan) {
    store.run(
      'INSERT OR IGNORE INTO task_acceptance_plans(plan_id,task_id,workspace_id,linked_at) VALUES(?,?,?,?)',
      planId, taskId, wsId, createdAt
    );
  }
  store.run(
    'INSERT OR REPLACE INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
    runId, wsId, rev, verdict, JSON.stringify(criteria.map(c => ({ id: c.id, status: verdict === 'pass' ? 'passed' : 'failed' }))), createdAt
  );
  store.run(
    'INSERT OR REPLACE INTO task_verification_links(workspace_id,task_id,checkpoint_sequence,plan_id,run_id,source_revision,created_at) VALUES(?,?,?,?,?,?,?)',
    wsId, taskId, seq, planId, runId, rev, createdAt
  );
}

test('P0 Task-bound & Revision-bound verification: all 15 required integrity cases', () => {
  withWorkspace(({ engine, store, wsId, rev, repo }) => {
    const t1 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 1', conversation_id: 'conv-p0-01' }).task_id;
    const t2 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 2', conversation_id: 'conv-p0-02' }).task_id;

    // 12. Missing task -> INCOMPLETE
    const missingTask = assessTaskIntegrity(store, wsId, { taskId: 'task-does-not-exist', currentRevision: rev });
    assert.equal(missingTask.status, 'INCOMPLETE');
    assert.equal(missingTask.reason, 'task_not_found');

    // 13. Missing verification run -> INCOMPLETE
    const noRun = assessTaskIntegrity(store, wsId, { taskId: t1, currentRevision: rev });
    assert.equal(noRun.status, 'INCOMPLETE');
    assert.equal(noRun.verification_scope.evidence_freshness, 'missing');

    // 3. Passing run with NO task link -> never VERIFIED
    store.run(
      'INSERT INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
      'run-unlinked', wsId, rev, 'pass', '[{"id":"c1","status":"passed"}]', new Date().toISOString()
    );
    const unlinkedRes = assessTaskIntegrity(store, wsId, { taskId: t1, currentRevision: rev });
    assert.equal(unlinkedRes.status, 'INCOMPLETE');

    // 1 & 15. Valid passing run linked to Task 1 and current revision -> VERIFIED within declared scope
    linkValidRun(store, { wsId, taskId: t1, seq: 1, planId: 'plan-t1', runId: 'run-t1', rev });
    const t1Verified = assessTaskIntegrity(store, wsId, { taskId: t1, currentRevision: rev });
    assert.equal(t1Verified.status, 'VERIFIED');
    assert.equal(t1Verified.verification_scope.linked_run_id, 'run-t1');
    assert.equal(t1Verified.verification_scope.linked_plan_id, 'plan-t1');
    assert.equal(t1Verified.verification_scope.evidence_freshness, 'fresh');
    assert.equal(t1Verified.verification_scope.independent_attestation, 'none');

    // 2. Passing run linked to ANOTHER task (Task 1) must NEVER verify Task 2
    const t2FromT1 = assessTaskIntegrity(store, wsId, { taskId: t2, currentRevision: rev });
    assert.equal(t2FromT1.status, 'INCOMPLETE');
    assert.equal(t2FromT1.verification_scope.linked_run_id, null);

    // 4. Passing run from an OLDER source revision -> never VERIFIED
    fs.writeFileSync(path.join(repo, 'app.js'), 'export const add = (a, b) => a + b + 1;\n');
    const rev2 = engine.sync(repo).revision;
    assert.notEqual(rev2, rev);
    const staleRev = assessTaskIntegrity(store, wsId, { taskId: t1, currentRevision: rev2 });
    assert.equal(staleRev.status, 'INCOMPLETE');
    assert.equal(staleRev.verification_scope.evidence_freshness, 'stale');

    // 5. Passing run linked to an OLDER checkpoint (even on the SAME revision!) -> never VERIFIED
    engine.evidence({ workspace: repo, operation: 'task_checkpoint', id: t1, v1: 1, completed: ['step 1'] });
    store.run('UPDATE task_checkpoints SET source_revision=? WHERE task_id=? AND sequence=2', rev, t1);
    const olderCheckpoint = assessTaskIntegrity(store, wsId, { taskId: t1, currentRevision: rev });
    assert.equal(olderCheckpoint.status, 'INCOMPLETE');
    assert.equal(olderCheckpoint.verification_scope.active_checkpoint_sequence, 2);
    assert.equal(olderCheckpoint.verification_scope.linked_checkpoint_sequence, 1);

    // 6. Passing run WITHOUT valid task_acceptance_plans binding -> never VERIFIED
    const t3 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 3', conversation_id: 'conv-p0-03' }).task_id;
    linkValidRun(store, { wsId, taskId: t3, seq: 1, planId: 'plan-unbound', runId: 'run-unbound', rev: rev2, bindPlan: false });
    const unboundPlanRes = assessTaskIntegrity(store, wsId, { taskId: t3, currentRevision: rev2 });
    assert.equal(unboundPlanRes.status, 'INCOMPLETE');
    assert.match(unboundPlanRes.reasons.join(' '), /not explicitly bound/);

    // 7. Empty acceptance criteria list -> never VERIFIED
    const t4 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 4', conversation_id: 'conv-p0-04' }).task_id;
    linkValidRun(store, { wsId, taskId: t4, seq: 1, planId: 'plan-empty', runId: 'run-empty', rev: rev2, criteria: [] });
    const emptyScopeRes = assessTaskIntegrity(store, wsId, { taskId: t4, currentRevision: rev2 });
    assert.equal(emptyScopeRes.status, 'INCOMPLETE');
    assert.match(emptyScopeRes.reasons.join(' '), /empty criteria/);

    // 8. Failed task-linked run -> FAILED
    const t5 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 5', conversation_id: 'conv-p0-05' }).task_id;
    linkValidRun(store, { wsId, taskId: t5, seq: 1, planId: 'plan-fail', runId: 'run-fail', rev: rev2, verdict: 'fail' });
    const failedRes = assessTaskIntegrity(store, wsId, { taskId: t5, currentRevision: rev2 });
    assert.equal(failedRes.status, 'FAILED');
    assert.equal(failedRes.human_review_required, true);

    // 9. Stale Checker review -> NEEDS_REVIEW (never VERIFIED)
    const t6 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 6', conversation_id: 'conv-p0-06' }).task_id;
    linkValidRun(store, { wsId, taskId: t6, seq: 1, planId: 'plan-t6', runId: 'run-t6', rev: rev2 });
    store.run(
      `INSERT INTO task_reviews(id,workspace_id,task_id,task_version,checkpoint_sequence,plan_id,source_revision,review_context_sha,reviewer_conversation_id,verdict,criteria_json,findings_json,manual_checks_json,surgical_scope_json,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      'rev-stale-1', wsId, t6, 1, 1, 'plan-t6', rev, 'sha256:' + 'a'.repeat(64), null, 'pass', '[]', '[]', '[]', '{}', new Date().toISOString()
    );
    const staleReviewRes = assessTaskIntegrity(store, wsId, { taskId: t6, currentRevision: rev2 });
    assert.equal(staleReviewRes.status, 'NEEDS_REVIEW');
    assert.equal(staleReviewRes.verification_scope.evidence_freshness, 'stale');

    // 10. File write AFTER linked passing run -> INCOMPLETE
    const t7 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 7', conversation_id: 'conv-p0-07' }).task_id;
    const t0 = new Date().toISOString();
    linkValidRun(store, { wsId, taskId: t7, seq: 1, planId: 'plan-t7', runId: 'run-t7', rev: rev2, createdAt: t0 });
    const later = new Date(Date.now() + 2500).toISOString();
    store.run(
      'INSERT INTO task_activity(workspace_id,task_id,conversation_id,checkpoint_sequence,kind,tool_name,target_hash,outcome,error_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      wsId, t7, 'conv-p0-07', 1, 'file_write', 'edit_file', 'hash-file', 'completed', null, later
    );
    const postWriteRes = assessTaskIntegrity(store, wsId, { taskId: t7, currentRevision: rev2 });
    assert.equal(postWriteRes.status, 'INCOMPLETE');
    assert.equal(postWriteRes.deterministic_evidence.unverified_writes_after_last_run, true);

    // 11. Incomplete activity observation limitation is always explicitly exposed
    assert.equal(t1Verified.deterministic_evidence.activity_observation.complete, false);
    assert.equal(t1Verified.verification_scope.activity_coverage, 'partial_supported_hooks_only');

    // 14. Malformed / corrupted evidence relationship JSON -> INCOMPLETE
    const t8 = engine.evidence({ workspace: repo, operation: 'task_start', task_summary: 'Task 8', conversation_id: 'conv-p0-08' }).task_id;
    linkValidRun(store, { wsId, taskId: t8, seq: 1, planId: 'plan-bad', runId: 'run-bad', rev: rev2 });
    store.run('UPDATE acceptance_plans SET criteria_json=? WHERE id=?', '{not-valid-json', 'plan-bad');
    const malformedRes = assessTaskIntegrity(store, wsId, { taskId: t8, currentRevision: rev2 });
    assert.equal(malformedRes.status, 'INCOMPLETE');
    assert.equal(malformedRes.verification_scope.evidence_completeness, 'malformed');
  });
});
