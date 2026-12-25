import { gitChanges } from './scanner.mjs';
import { assessTaskIntegrity } from './integrity-verifier.mjs';
import { readRuntimeStatus } from './hook-status.mjs';
import { dataDir } from './security.mjs';

/**
 * Single-invocation, CLI-first local workspace brief.
 * Combines incremental sync, changed-file discovery, bounded impact analysis,
 * optional revision-cached context assembly, and optional task-bound integrity
 * assessment in ONE deterministic local call without requiring any MCP server.
 */
export function buildWorkspaceBrief(engine, workspace, {
  changed = [],
  query = '',
  taskId = null,
  diagnostic = false,
  baseDir = dataDir(),
  conversationId = null
} = {}) {
  const t0 = performance.now();
  const synced = engine.sync(workspace, { verifyIntegrity: true });
  const detectedChanged = Array.isArray(changed) && changed.length > 0
    ? [...new Set(changed.map(c => String(c || '').trim()).filter(Boolean))].sort()
    : gitChanges(synced.root);

  let impact = null;
  if (detectedChanged.length > 0) {
    const rawImpact = engine.impact({ workspace: synced.root, changed: detectedChanged, depth: 4 });
    impact = diagnostic
      ? rawImpact
      : {
          changed: rawImpact.changed,
          risk: rawImpact.risk,
          signals: rawImpact.signals,
          affected_total: rawImpact.affected_total,
          affected_sample: (rawImpact.affected || []).slice(0, 10).map(a => a.path || a.id),
          direct_importers: rawImpact.direct_importers,
          barrel_consumers: rawImpact.barrel_consumers,
          related_tests: (rawImpact.related_tests || []).slice(0, 8),
          related_tests_total: rawImpact.related_tests_total,
          fallback_test_candidates: (rawImpact.fallback_test_candidates || []).slice(0, 5),
          cache_hit: Boolean(rawImpact.cache_hit),
          uncertainty: (rawImpact.uncertainty || []).slice(0, 4),
        };
  }

  let context = null;
  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  if (trimmedQuery) {
    const assembled = engine.context({
      workspace: synced.root,
      action: 'assemble',
      query: trimmedQuery,
      changed: detectedChanged,
    });
    context = diagnostic
      ? assembled
      : {
          query: trimmedQuery,
          revision: assembled.revision || synced.revision,
          cache_hit: Boolean(assembled.cache_hit),
          selected_files: (assembled.selected_files || assembled.files || []).slice(0, 8),
          estimated_tokens: assembled.estimated_tokens ?? null,
          budget_adherent: assembled.budget_adherent ?? null,
        };
  }

  let taskIntegrity = null;
  if (typeof taskId === 'string' && taskId.trim()) {
    const full = assessTaskIntegrity(engine.store, synced.wsId, {
      taskId: taskId.trim(),
      currentRevision: synced.revision,
    });
    taskIntegrity = diagnostic
      ? full
      : {
          status: full.status,
          reasons: full.reasons,
          human_review_required: full.human_review_required,
          verification_scope: full.verification_scope,
        };
  }

  const runtimeStatus = readRuntimeStatus(baseDir, { conversationId });
  const durationMs = Number((performance.now() - t0).toFixed(2));
  const scanStats = synced.index?.scan_stats || {};

  return {
    schema: 'pilah-cli-brief-v1',
    execution_mode: 'cli_first_local',
    mcp_required: false,
    revision: synced.revision,
    source_integrity_complete: synced.source_integrity_complete !== false,
    changed_files: detectedChanged.slice(0, diagnostic ? 200 : 25),
    changed_files_total: detectedChanged.length,
    impact,
    context,
    task_integrity: taskIntegrity,
    runtime_state: runtimeStatus ? { state: runtimeStatus.state, complexity: runtimeStatus.complexity, is_stale: runtimeStatus.is_stale } : { state: 'Unknown' },
    local_metrics: {
      duration_ms: durationMs,
      files_read: scanStats.read_files ?? 0,
      files_reused: scanStats.reused_files ?? 0,
      scanned_candidates: scanStats.scanned_candidates ?? 0,
      incremental_patched: Boolean(synced.incremental_patched),
    },
    ...(detectedChanged.length === 0 && !trimmedQuery && !taskIntegrity
      ? { notice: 'No changed files, query, or task_id supplied; graph synced cleanly with zero speculative summary.' }
      : {}),
  };
}
