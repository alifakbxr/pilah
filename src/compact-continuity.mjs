import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { compressContextText } from './context-compressor.mjs';

function estTokens(text) {
  return text ? Math.max(1, Math.ceil(String(text).length / 4)) : 0;
}

/**
 * Builds a prioritized, token-budgeted continuity package for pre/post-/compact recovery.
 * Priority tiers:
 *   - critical: user goal, safety/blocking errors, confirmed decisions, active files, next action
 *   - important: completed steps, pending steps, verification status, progress_log
 *   - optional: historical notes (dropped first when budget is tight)
 */
export function buildCompactContinuityPackage(store, workspaceId, {
  taskId = null,
  maxTokens = 1200,
  blockingErrors = [],
  activeFiles = [],
  safetyConstraints = []
} = {}) {
  let task = null;
  let checkpoint = null;
  let latestReview = null;

  if (store && workspaceId) {
    if (taskId) {
      task = store.get('SELECT * FROM tasks WHERE id = ? AND workspace_id = ?', taskId, workspaceId);
    } else {
      task = store.get(
        'SELECT * FROM tasks WHERE workspace_id = ? ORDER BY CASE status WHEN \'in_progress\' THEN 0 WHEN \'blocked\' THEN 1 ELSE 2 END, updated_at DESC LIMIT 1',
        workspaceId
      );
    }
    if (task) {
      checkpoint = store.get('SELECT * FROM task_checkpoints WHERE task_id = ? ORDER BY sequence DESC LIMIT 1', task.id);
      latestReview = store.get('SELECT verdict, source_revision, created_at FROM task_reviews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1', task.id);
      if (!activeFiles.length && checkpoint) {
        try {
          activeFiles = store.all(
            'SELECT file_path FROM task_context_files WHERE task_id = ? AND checkpoint_sequence = ? ORDER BY role, file_path LIMIT 15',
            task.id,
            checkpoint.sequence
          ).map(r => r.file_path);
        } catch {}
      }
    }
  }

  const completed = checkpoint?.completed_json ? JSON.parse(checkpoint.completed_json) : [];
  const pending = checkpoint?.pending_json ? JSON.parse(checkpoint.pending_json) : [];
  const decisions = checkpoint?.decisions_json ? JSON.parse(checkpoint.decisions_json) : [];
  const acceptance = checkpoint?.acceptance_json ? JSON.parse(checkpoint.acceptance_json) : [];
  const progressLog = checkpoint?.progress_log_json ? JSON.parse(checkpoint.progress_log_json) : null;

  const critical = {
    goal: task?.goal || 'No active tracked task',
    phase: task?.phase || 'unknown',
    status: task?.status || 'unknown',
    source_revision: checkpoint?.source_revision || null,
    safety_constraints: safetyConstraints.slice(0, 8),
    confirmed_decisions: decisions.slice(0, 8),
    active_files: activeFiles.slice(0, 15),
    blocking_errors: blockingErrors.slice(0, 6),
    next_action: progressLog?.next_step || checkpoint?.next_action || 'Verify current state against disk before continuing'
  };

  const important = {
    completed: completed.slice(0, 10),
    pending: pending.slice(0, 10),
    acceptance_criteria: acceptance.slice(0, 8),
    verification_verdict: latestReview ? `${latestReview.verdict} (${latestReview.source_revision || 'unpinned'})` : 'unverified',
    progress_log: progressLog
  };

  // Render compact structured text respecting token budget
  const lines = [
    `[PILAH CONTINUITY PACKAGE]`,
    `GOAL: ${critical.goal}`,
    `STATE: ${critical.status} | PHASE: ${critical.phase}${critical.source_revision ? ` | REV: ${critical.source_revision}` : ''}`,
    `NEXT: ${critical.next_action}`
  ];

  if (critical.safety_constraints.length) {
    lines.push(`CONSTRAINTS: ${critical.safety_constraints.join(' ; ')}`);
  }
  if (critical.blocking_errors.length) {
    lines.push(`BLOCKERS: ${critical.blocking_errors.join(' ; ')}`);
  }
  if (critical.confirmed_decisions.length) {
    lines.push(`DECISIONS:\n${critical.confirmed_decisions.map(d => `- ${d}`).join('\n')}`);
  }
  if (critical.active_files.length) {
    lines.push(`ACTIVE_FILES: ${critical.active_files.join(', ')}`);
  }

  let rendered = lines.join('\n');
  let droppedImportant = false;

  const importantLines = [];
  if (important.completed.length) importantLines.push(`DONE: ${important.completed.join(' ; ')}`);
  if (important.pending.length) importantLines.push(`PENDING: ${important.pending.join(' ; ')}`);
  if (important.acceptance_criteria.length) importantLines.push(`CRITERIA: ${important.acceptance_criteria.join(' ; ')}`);
  importantLines.push(`VERIFY: ${important.verification_verdict}`);

  const importantBlock = importantLines.join('\n');
  if (estTokens(rendered + '\n' + importantBlock) <= maxTokens) {
    rendered += '\n' + importantBlock;
  } else {
    droppedImportant = true;
  }

  const compressed = compressContextText(rendered, { level: 'standard' });
  const estimatedTokens = estTokens(compressed.output);
  const budgetOverflow = estimatedTokens > maxTokens;

  return {
    schema: 'pilah-compact-continuity-v1',
    task_id: task?.id || null,
    critical,
    important,
    dropped_important_for_budget: droppedImportant,
    budget_overflow: budgetOverflow,
    rendered: compressed.output,
    estimated_tokens: estimatedTokens,
    token_estimate_method: 'heuristic_chars_div_4',
    actual_provider_tokens: null,
    budget_tokens: maxTokens,
    native_compact_limitation: 'Antigravity /compact runs inside the host runtime without a pre-compact hook; generate or inspect this continuity package explicitly before/after compaction.'
  };
}

/**
 * Verifies post-compact continuity assumptions against actual files on disk and git state.
 */
export function verifyPostCompactState(continuityPkg, workspaceRoot) {
  if (!continuityPkg || typeof continuityPkg !== 'object') {
    throw new Error('continuityPkg is required');
  }
  const activeFiles = Array.isArray(continuityPkg.critical?.active_files)
    ? continuityPkg.critical.active_files
    : [];
  const missingFiles = [];
  const verifiedFiles = [];

  for (const rel of activeFiles) {
    const abs = path.resolve(workspaceRoot, rel);
    if (!abs.startsWith(path.resolve(workspaceRoot) + path.sep)) continue;
    if (fs.existsSync(abs)) verifiedFiles.push(rel);
    else missingFiles.push(rel);
  }

  let currentHead = null;
  try {
    currentHead = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch {}

  const expectedRev = continuityPkg.critical?.source_revision || null;
  const revisionChanged = Boolean(expectedRev && currentHead && !currentHead.startsWith(expectedRev) && !expectedRev.startsWith(currentHead));

  return {
    verified: missingFiles.length === 0 && !revisionChanged,
    verified_files: verifiedFiles,
    missing_files: missingFiles,
    expected_revision: expectedRev,
    current_revision: currentHead,
    revision_changed: revisionChanged
  };
}
