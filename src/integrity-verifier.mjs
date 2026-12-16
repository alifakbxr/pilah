import { analyzeTaskActivity } from './task-activity.mjs';

const COMPLEXITY_THRESHOLDS = {
  low: { repeat: 0.55, rework: 0.55, fail: 0.45 },
  medium: { repeat: 0.65, rework: 0.65, fail: 0.55 },
  high: { repeat: 0.78, rework: 0.75, fail: 0.65 }
};

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function parseJsonArraySafe(raw) {
  if (typeof raw !== 'string') return { ok: false, items: [] };
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? { ok: true, items: parsed } : { ok: false, items: [] };
  } catch {
    return { ok: false, items: [] };
  }
}

export function assessTaskIntegrity(store, workspaceId, {
  taskId,
  currentRevision = null,
  windowMinutes = 30,
  complexity = 'medium',
  localAiAnalyzer = null
} = {}) {
  const activity = analyzeTaskActivity(store, workspaceId, { taskId, windowMinutes });
  if (activity.status === 'not_found') {
    return {
      status: 'INCOMPLETE',
      reasons: ['Task not found in this authorized workspace.'],
      reason: 'task_not_found',
      human_review_required: true,
      deterministic_evidence: null,
      behavioral_drift: null,
      verification_scope: {
        scope: 'task_and_revision_bound_local_evidence',
        current_revision: typeof currentRevision === 'string' && currentRevision ? currentRevision : null,
        linked_task_id: taskId || null,
        active_checkpoint_sequence: null,
        linked_checkpoint_sequence: null,
        linked_run_id: null,
        linked_plan_id: null,
        acceptance_criteria_count: 0,
        evidence_freshness: 'missing',
        evidence_completeness: 'incomplete',
        independent_attestation: 'none',
        activity_coverage: 'partial_supported_hooks_only'
      },
      optional_local_ai: { enabled: false, status: 'not_configured', policy: 'advisory_only_never_sole_blocker' }
    };
  }

  const wsRow = store.get(
    'SELECT current_revision_id, indexed_revision_id FROM workspaces WHERE id=?',
    workspaceId
  );
  const effectiveCurrentRevision =
    (typeof currentRevision === 'string' && currentRevision.trim() ? currentRevision.trim() : null) ||
    wsRow?.current_revision_id ||
    wsRow?.indexed_revision_id ||
    null;

  const activeCheckpoint = store.get(
    'SELECT sequence, source_revision, acceptance_json, created_at FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',
    taskId
  );
  const activeCheckpointSequence = activeCheckpoint?.sequence ?? (activity.checkpoint_sequence || 0);

  const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const rows = store.all(
    `SELECT kind,target_hash,outcome,error_hash,created_at FROM task_activity
     WHERE task_id=? AND checkpoint_sequence=? AND created_at>=? ORDER BY created_at DESC LIMIT 200`,
    taskId, activeCheckpointSequence, since
  );

  const reads = rows.filter(r => r.kind === 'file_read');
  const writes = rows.filter(r => r.kind === 'file_write');
  const cmds = rows.filter(r => r.kind === 'terminal_command');
  const failedCmds = cmds.filter(r => r.outcome === 'failed');
  const uniqueReads = new Set(reads.map(r => r.target_hash).filter(Boolean)).size;
  const uniqueWrites = new Set(writes.map(r => r.target_hash).filter(Boolean)).size;
  const latestWriteAt = writes.length ? writes[0].created_at : null;

  // Task-specific verification link lookup (NEVER infer ownership from workspace-wide runs)
  const linkedRun = store.get(
    `SELECT
       l.checkpoint_sequence AS link_checkpoint_sequence,
       l.plan_id AS link_plan_id,
       l.run_id AS link_run_id,
       l.source_revision AS link_source_revision,
       l.created_at AS link_created_at,
       r.id AS run_id,
       r.workspace_id AS run_workspace_id,
       r.revision_id AS run_revision_id,
       r.verdict AS run_verdict,
       r.criteria_json AS run_criteria_json,
       r.created_at AS run_created_at,
       p.id AS plan_id,
       p.workspace_id AS plan_workspace_id,
       p.revision_id AS plan_revision_id,
       p.criteria_json AS plan_criteria_json,
       tap.task_id AS plan_bound_task_id
     FROM task_verification_links l
     LEFT JOIN runs r ON r.id = l.run_id AND r.workspace_id = l.workspace_id
     LEFT JOIN acceptance_plans p ON p.id = l.plan_id AND p.workspace_id = l.workspace_id
     LEFT JOIN task_acceptance_plans tap ON tap.plan_id = l.plan_id AND tap.workspace_id = l.workspace_id
     WHERE l.workspace_id = ? AND l.task_id = ?
     ORDER BY l.checkpoint_sequence DESC, l.created_at DESC
     LIMIT 1`,
    workspaceId, taskId
  );

  const linkedRunCountRow = store.get(
    'SELECT COUNT(*) AS n FROM task_verification_links WHERE workspace_id=? AND task_id=?',
    workspaceId, taskId
  );

  const latestReview = store.get(
    `SELECT id, verdict, checkpoint_sequence, source_revision, plan_id, created_at
     FROM task_reviews
     WHERE workspace_id=? AND task_id=?
     ORDER BY created_at DESC LIMIT 1`,
    workspaceId, taskId
  );

  const latestRunVerdict = linkedRun?.run_verdict || null;
  const latestReviewVerdict = latestReview?.verdict || null;

  // Evaluate revision, checkpoint, acceptance plan, and relationship integrity
  let malformedRelationship = false;
  let missingRevisionProvenance = false;
  let revisionStale = false;
  let checkpointMismatch = false;
  let missingPlanBinding = false;
  let emptyAcceptanceScope = false;
  let planCriteriaCount = 0;

  if (!effectiveCurrentRevision) {
    missingRevisionProvenance = true;
  }

  if (linkedRun) {
    if (!linkedRun.run_id || !linkedRun.plan_id) {
      malformedRelationship = true;
    }
    if (linkedRun.plan_bound_task_id !== taskId) {
      missingPlanBinding = true;
    }
    if (linkedRun.link_checkpoint_sequence !== activeCheckpointSequence) {
      checkpointMismatch = true;
    }

    const planParsed = parseJsonArraySafe(linkedRun.plan_criteria_json);
    const runParsed = parseJsonArraySafe(linkedRun.run_criteria_json);
    if (!planParsed.ok || !runParsed.ok) {
      malformedRelationship = true;
    } else {
      planCriteriaCount = planParsed.items.length;
      if (planCriteriaCount === 0) {
        emptyAcceptanceScope = true;
      }
    }

    const revFields = [
      effectiveCurrentRevision,
      linkedRun.run_revision_id,
      linkedRun.link_source_revision,
      linkedRun.plan_revision_id,
      activeCheckpoint?.source_revision || null
    ];
    if (revFields.some(r => typeof r !== 'string' || !r.trim())) {
      missingRevisionProvenance = true;
    } else if (revFields.some(r => r !== effectiveCurrentRevision)) {
      revisionStale = true;
    }
  } else {
    // Check whether a bound plan even exists for this task
    const boundPlan = store.get(
      `SELECT p.criteria_json FROM task_acceptance_plans tap
       JOIN acceptance_plans p ON p.id = tap.plan_id AND p.workspace_id = tap.workspace_id
       WHERE tap.workspace_id=? AND tap.task_id=?
       ORDER BY tap.linked_at DESC LIMIT 1`,
      workspaceId, taskId
    );
    if (boundPlan) {
      const parsed = parseJsonArraySafe(boundPlan.criteria_json);
      if (parsed.ok) planCriteriaCount = parsed.items.length;
    }
  }

  const reviewIsStale = Boolean(
    latestReview && (
      latestReviewVerdict === 'stale' ||
      (effectiveCurrentRevision && latestReview.source_revision && latestReview.source_revision !== effectiveCurrentRevision) ||
      (activeCheckpointSequence > 0 && latestReview.checkpoint_sequence !== activeCheckpointSequence)
    )
  );

  const unverifiedWritesAfterLastRun = Boolean(
    latestWriteAt && (!linkedRun || !linkedRun.run_created_at || latestRunVerdict !== 'pass' || latestWriteAt > linkedRun.run_created_at)
  );

  // Layer 1: Deterministic execution & tool telemetry
  const deterministicEvidence = {
    task_id: taskId,
    task_status: activity.task_status,
    task_version: activity.task_version,
    checkpoint_sequence: activeCheckpointSequence,
    current_revision: effectiveCurrentRevision,
    events_in_window: rows.length,
    file_reads: reads.length,
    unique_read_targets: uniqueReads,
    file_writes: writes.length,
    unique_write_targets: uniqueWrites,
    terminal_commands: cmds.length,
    failed_commands: failedCmds.length,
    verification_runs_recorded: Number(linkedRunCountRow?.n || 0),
    linked_run_id: linkedRun?.run_id || null,
    linked_plan_id: linkedRun?.plan_id || null,
    latest_run_verdict: latestRunVerdict,
    latest_review_verdict: latestReviewVerdict,
    unverified_writes_after_last_run: unverifiedWritesAfterLastRun,
    loop_findings: activity.findings || [],
    activity_observation: {
      scope: 'supported_native_tool_events_only',
      complete: false,
      note: 'Observes only supported native tool hooks; absence of recorded writes does not prove no filesystem modifications occurred.'
    }
  };

  // Layer 2: Behavioral & workflow drift (calibrated by task complexity)
  const thresholds = COMPLEXITY_THRESHOLDS[complexity] || COMPLEXITY_THRESHOLDS.medium;
  const explorationRepeatRatio = reads.length >= 4 ? round3(1 - uniqueReads / reads.length) : 0;
  const reworkRatio = writes.length >= 4 ? round3(1 - uniqueWrites / writes.length) : 0;
  const commandFailureRatio = cmds.length >= 3 ? round3(failedCmds.length / cmds.length) : 0;
  const driftSignals = [];
  if (reads.length >= 4 && explorationRepeatRatio > thresholds.repeat) {
    driftSignals.push({ code: 'elevated_repeated_exploration', ratio: explorationRepeatRatio, threshold: thresholds.repeat });
  }
  if (writes.length >= 4 && reworkRatio > thresholds.rework) {
    driftSignals.push({ code: 'elevated_rework', ratio: reworkRatio, threshold: thresholds.rework });
  }
  if (cmds.length >= 3 && commandFailureRatio > thresholds.fail) {
    driftSignals.push({ code: 'elevated_command_failures', ratio: commandFailureRatio, threshold: thresholds.fail });
  }
  const behavioralDrift = {
    complexity_baseline: complexity in COMPLEXITY_THRESHOLDS ? complexity : 'medium',
    exploration_repeat_ratio: explorationRepeatRatio,
    rework_ratio: reworkRatio,
    command_failure_ratio: commandFailureRatio,
    drift_signals: driftSignals,
    note: 'Behavioral ratios are complexity-calibrated indicators, never standalone proof of error.'
  };

  // Layer 3: Optional local AI analysis boundary (strictly advisory, zero external APIs)
  let optionalLocalAi = {
    enabled: false,
    status: 'not_configured',
    policy: 'advisory_only_never_sole_blocker_never_authorship_proof'
  };
  if (typeof localAiAnalyzer === 'function') {
    try {
      const result = localAiAnalyzer({ deterministicEvidence, behavioralDrift });
      optionalLocalAi = {
        enabled: true,
        status: 'advisory_completed',
        advisory: result && typeof result === 'object' ? result : { note: String(result ?? '') },
        policy: 'advisory_only_never_sole_blocker_never_authorship_proof'
      };
    } catch (err) {
      optionalLocalAi = {
        enabled: true,
        status: 'isolated_error',
        error: String(err?.message || err).slice(0, 200),
        policy: 'advisory_only_never_sole_blocker_never_authorship_proof'
      };
    }
  }

  // Layer 4: Provenance-backed Integrity Aggregator (probabilistic signals never decide alone)
  const hasWarningLoop = deterministicEvidence.loop_findings.some(f => f.severity === 'warning');
  let status = 'INCOMPLETE';
  const reasons = [];

  if (latestRunVerdict === 'fail' || latestReviewVerdict === 'fail') {
    status = 'FAILED';
    reasons.push('Latest task-linked verification run or Checker review reported fail.');
  } else if (activity.task_status === 'blocked') {
    status = 'BLOCKED';
    reasons.push('Task is explicitly marked blocked.');
  } else if (!linkedRun) {
    status = 'INCOMPLETE';
    reasons.push('No task-linked verification run recorded for this task.');
  } else if (malformedRelationship) {
    status = 'INCOMPLETE';
    reasons.push('Linked verification run or acceptance plan metadata is malformed or missing.');
  } else if (missingPlanBinding) {
    status = 'INCOMPLETE';
    reasons.push('Verification run references an acceptance plan not explicitly bound to this task.');
  } else if (emptyAcceptanceScope) {
    status = 'INCOMPLETE';
    reasons.push('Acceptance plan has an empty criteria list; task verification requires explicit acceptance scope.');
  } else if (missingRevisionProvenance) {
    status = 'INCOMPLETE';
    reasons.push('Missing source revision provenance on workspace, checkpoint, acceptance plan, or verification run.');
  } else if (checkpointMismatch) {
    status = 'INCOMPLETE';
    reasons.push('Latest task-linked verification run belongs to an older checkpoint sequence.');
  } else if (revisionStale) {
    status = 'INCOMPLETE';
    reasons.push('Latest task-linked verification run, checkpoint, or acceptance plan does not match the current source revision.');
  } else if (unverifiedWritesAfterLastRun) {
    status = 'INCOMPLETE';
    reasons.push('Source writes occurred after the latest passing task-linked verification run.');
  } else if (hasWarningLoop || driftSignals.length > 0 || latestReviewVerdict === 'inconclusive' || reviewIsStale) {
    status = 'NEEDS_REVIEW';
    if (hasWarningLoop) reasons.push('Deterministic loop warnings detected since latest checkpoint.');
    if (driftSignals.length > 0) reasons.push('Complexity-calibrated behavioral drift indicators present.');
    if (latestReviewVerdict === 'inconclusive') reasons.push('Latest Checker review is inconclusive.');
    if (reviewIsStale) reasons.push('Latest Checker review is stale relative to the active checkpoint or current source revision.');
  } else if (latestRunVerdict === 'pass') {
    status = 'VERIFIED';
    reasons.push('Task-linked verification run passed for the active checkpoint, bound acceptance plan, and current source revision within declared local scope.');
  } else {
    status = 'INCOMPLETE';
    reasons.push('Task-linked verification run did not produce a passing verdict.');
  }

  const evidenceFreshness = !linkedRun
    ? 'missing'
    : (revisionStale || checkpointMismatch || unverifiedWritesAfterLastRun || reviewIsStale ? 'stale' : (missingRevisionProvenance ? 'unknown' : 'fresh'));
  const evidenceCompleteness = malformedRelationship
    ? 'malformed'
    : (status === 'VERIFIED' ? 'complete_within_declared_scope' : (linkedRun ? 'partial' : 'incomplete'));

  return {
    status,
    reasons,
    human_review_required: status === 'NEEDS_REVIEW' || status === 'BLOCKED' || status === 'FAILED',
    deterministic_evidence: deterministicEvidence,
    behavioral_drift: behavioralDrift,
    verification_scope: {
      scope: 'task_and_revision_bound_local_evidence',
      current_revision: effectiveCurrentRevision,
      linked_task_id: taskId,
      active_checkpoint_sequence: activeCheckpointSequence,
      linked_checkpoint_sequence: linkedRun?.link_checkpoint_sequence ?? null,
      linked_run_id: linkedRun?.run_id ?? null,
      linked_plan_id: linkedRun?.plan_id ?? null,
      acceptance_criteria_count: planCriteriaCount,
      evidence_freshness: evidenceFreshness,
      evidence_completeness: evidenceCompleteness,
      independent_attestation: 'none',
      activity_coverage: 'partial_supported_hooks_only',
      limitations: [
        'Local machine test reports are local execution evidence, not independent external attestation.',
        'Task activity observation covers only supported native tool hooks and cannot prove absence of out-of-band file changes.'
      ]
    },
    optional_local_ai: optionalLocalAi,
    provenance: {
      sources: ['task_activity', 'task_verification_links', 'runs', 'acceptance_plans', 'task_acceptance_plans', 'task_checkpoints', 'task_reviews', 'tasks'],
      window_minutes: windowMinutes,
      analyzed_at: new Date().toISOString()
    }
  };
}
