import { analyzeTaskActivity } from './task-activity.mjs';

const COMPLEXITY_THRESHOLDS = {
  low: { repeat: 0.55, rework: 0.55, fail: 0.45 },
  medium: { repeat: 0.65, rework: 0.65, fail: 0.55 },
  high: { repeat: 0.78, rework: 0.75, fail: 0.65 }
};

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export function assessTaskIntegrity(store, workspaceId, {
  taskId,
  windowMinutes = 30,
  complexity = 'medium',
  localAiAnalyzer = null
} = {}) {
  const activity = analyzeTaskActivity(store, workspaceId, { taskId, windowMinutes });
  if (activity.status === 'not_found') {
    return {
      status: 'INCOMPLETE',
      reason: 'task_not_found',
      human_review_required: true,
      deterministic_evidence: null,
      behavioral_drift: null,
      optional_local_ai: { enabled: false, status: 'not_configured', policy: 'advisory_only_never_sole_blocker' }
    };
  }

  const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
  const rows = store.all(
    `SELECT kind,target_hash,outcome,error_hash,created_at FROM task_activity
     WHERE task_id=? AND checkpoint_sequence=? AND created_at>=? ORDER BY created_at DESC LIMIT 200`,
    taskId, activity.checkpoint_sequence || 0, since
  );

  const reads = rows.filter(r => r.kind === 'file_read');
  const writes = rows.filter(r => r.kind === 'file_write');
  const cmds = rows.filter(r => r.kind === 'terminal_command');
  const failedCmds = cmds.filter(r => r.outcome === 'failed');
  const uniqueReads = new Set(reads.map(r => r.target_hash).filter(Boolean)).size;
  const uniqueWrites = new Set(writes.map(r => r.target_hash).filter(Boolean)).size;
  const latestWriteAt = writes.length ? writes[0].created_at : null;

  const latestRun = store.get(
    'SELECT id,verdict,created_at FROM runs WHERE workspace_id=? ORDER BY created_at DESC LIMIT 1',
    workspaceId
  );
  const runCountRow = store.get('SELECT COUNT(*) AS n FROM runs WHERE workspace_id=?', workspaceId);
  const latestReview = store.get(
    'SELECT id,verdict,created_at FROM task_reviews WHERE workspace_id=? AND task_id=? ORDER BY created_at DESC LIMIT 1',
    workspaceId, taskId
  );

  const latestRunVerdict = latestRun?.verdict || null;
  const latestReviewVerdict = latestReview?.verdict || null;
  const unverifiedWritesAfterLastRun = Boolean(
    latestWriteAt && (!latestRun || latestRunVerdict !== 'pass' || latestWriteAt > latestRun.created_at)
  );

  // Layer 1: Deterministic execution & tool telemetry
  const deterministicEvidence = {
    task_id: taskId,
    task_status: activity.task_status,
    task_version: activity.task_version,
    checkpoint_sequence: activity.checkpoint_sequence,
    events_in_window: rows.length,
    file_reads: reads.length,
    unique_read_targets: uniqueReads,
    file_writes: writes.length,
    unique_write_targets: uniqueWrites,
    terminal_commands: cmds.length,
    failed_commands: failedCmds.length,
    verification_runs_recorded: Number(runCountRow?.n || 0),
    latest_run_verdict: latestRunVerdict,
    latest_review_verdict: latestReviewVerdict,
    unverified_writes_after_last_run: unverifiedWritesAfterLastRun,
    loop_findings: activity.findings || []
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
    reasons.push('Latest verification run or Checker review reported fail.');
  } else if (activity.task_status === 'blocked') {
    status = 'BLOCKED';
    reasons.push('Task is explicitly marked blocked.');
  } else if (unverifiedWritesAfterLastRun) {
    status = 'INCOMPLETE';
    reasons.push('Source writes occurred without a subsequent passing verification run.');
  } else if (hasWarningLoop || driftSignals.length > 0 || latestReviewVerdict === 'inconclusive' || latestReviewVerdict === 'stale') {
    status = 'NEEDS_REVIEW';
    if (hasWarningLoop) reasons.push('Deterministic loop warnings detected since latest checkpoint.');
    if (driftSignals.length > 0) reasons.push('Complexity-calibrated behavioral drift indicators present.');
    if (latestReviewVerdict === 'inconclusive' || latestReviewVerdict === 'stale') reasons.push(`Latest Checker review is ${latestReviewVerdict}.`);
  } else if (latestRunVerdict === 'pass') {
    status = 'VERIFIED';
    reasons.push('Latest verification run passed with no subsequent unverified writes or blocking findings.');
  } else {
    status = 'INCOMPLETE';
    reasons.push('No passing verification run recorded yet for this workspace.');
  }

  return {
    status,
    reasons,
    human_review_required: status === 'NEEDS_REVIEW' || status === 'BLOCKED' || status === 'FAILED',
    deterministic_evidence: deterministicEvidence,
    behavioral_drift: behavioralDrift,
    optional_local_ai: optionalLocalAi,
    provenance: {
      sources: ['task_activity', 'runs', 'task_reviews', 'tasks'],
      window_minutes: windowMinutes,
      analyzed_at: new Date().toISOString()
    }
  };
}
