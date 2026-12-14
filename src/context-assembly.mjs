import fs from 'node:fs';
import path from 'node:path';
import { safeFile, getCompactMode, sha256 } from './security.mjs';
import { analyzeImpact } from './graph.mjs';
import { planContext } from './context-planner.mjs';
import { buildCompactContinuityPackage } from './compact-continuity.mjs';
import { deduplicateContextFragments } from './context-compressor.mjs';
import { skeletonizeCode } from './tokens.mjs';
import { classifyTask } from './task-classifier.mjs';

const MAX_CACHE_ENTRIES = 24;
const assemblyCache = new Map();

function estimateLocalTokens(text) {
  if (!text) return 0;
  return Math.ceil(Buffer.byteLength(String(text), 'utf8') / 4);
}

function cacheKey({ wsId, revision, task, changed, query, budgetTokens, compact }) {
  return sha256(JSON.stringify({
    wsId,
    revision,
    task: String(task || ''),
    changed: [...changed].sort(),
    query: String(query || ''),
    budgetTokens,
    compact,
  }));
}

function readBoundedSkeleton(root, relPath, maxChars) {
  try {
    const full = safeFile(root, relPath);
    const stat = fs.statSync(full);
    if (!stat.isFile() || stat.size > 128 * 1024) return null;
    const raw = fs.readFileSync(full, 'utf8');
    const skel = skeletonizeCode(raw, path.extname(relPath));
    const clipped = skel.length > maxChars ? skel.slice(0, maxChars) : skel;
    return {
      path: relPath,
      skeleton: clipped,
      truncated: clipped.length < skel.length,
      estimated_tokens: estimateLocalTokens(clipped),
    };
  } catch {
    return null;
  }
}

export function clearContextAssemblyCache() {
  assemblyCache.clear();
}

/**
 * Assemble a bounded, priority-ordered context packet for a task.
 * Invalidated automatically by workspace revision changes.
 */
export function assembleContext(engine, {
  workspace,
  task = '',
  changed = [],
  query = '',
  budgetTokens = 2500,
} = {}) {
  const s = engine.sync(workspace, { verifyIntegrity: true });
  const compact = getCompactMode();
  const normalizedChanged = Array.isArray(changed) ? changed.filter((x) => typeof x === 'string' && x.trim()) : [];
  const budget = Math.max(400, Math.min(12000, Number.isFinite(budgetTokens) ? Math.floor(budgetTokens) : 2500));
  const key = cacheKey({
    wsId: s.wsId,
    revision: s.revision,
    task,
    changed: normalizedChanged,
    query,
    budgetTokens: budget,
    compact,
  });

  const cached = assemblyCache.get(key);
  if (cached) {
    return { ...cached, cache_hit: true };
  }

  const effectiveTask = String(task || query || '').trim();
  const planned = planContext(engine.store, s.wsId, {
    task: effectiveTask,
    seedFiles: normalizedChanged,
    budgetTokens: Math.floor(budget * 0.5),
    compact,
  });

  const impact = normalizedChanged.length > 0
    ? analyzeImpact(engine.store, s.wsId, s.root, { changed: normalizedChanged, depth: 2, compact })
    : { affected: [], tests: [], blast_radius: 0 };

  const blastRadius = Array.isArray(impact?.affected) ? impact.affected.length : (impact?.blast_radius || 0);
  const classification = classifyTask({
    userInput: effectiveTask,
    changedFiles: normalizedChanged,
    graphMetrics: { blastRadius },
    workspaceAuthorized: true,
  });

  let continuity = null;
  try {
    continuity = buildCompactContinuityPackage(engine.store, s.wsId, {
      maxTokens: Math.min(600, Math.floor(budget * 0.2)),
      activeFiles: normalizedChanged,
    });
  } catch {}

  const priorityCandidates = [];
  const selectedPaths = Array.isArray(planned?.selected_files) ? planned.selected_files.map((f) => f.path || f).filter(Boolean) : [];
  const depPaths = Array.isArray(impact?.affected) ? impact.affected.map((a) => a.path || a).filter(Boolean) : [];
  const testPaths = Array.isArray(impact?.tests) ? impact.tests.map((t) => t.path || t).filter(Boolean) : [];

  for (const rel of normalizedChanged) priorityCandidates.push({ role: 'changed_file', path: rel });
  for (const rel of selectedPaths) {
    if (!normalizedChanged.includes(rel)) priorityCandidates.push({ role: 'planned_file', path: rel });
  }
  for (const rel of depPaths) {
    if (!normalizedChanged.includes(rel) && !selectedPaths.includes(rel)) {
      priorityCandidates.push({ role: 'direct_dependency', path: rel });
    }
  }
  for (const rel of testPaths) {
    priorityCandidates.push({ role: 'test', path: rel });
  }

  let usedTokens = estimateLocalTokens(effectiveTask) + (continuity ? estimateLocalTokens(JSON.stringify(continuity)) : 0);
  const perFileMaxChars = compact ? 1200 : 2800;
  const includedFiles = [];
  const overflowDropped = [];
  const seen = new Set();

  for (const item of priorityCandidates) {
    if (seen.has(item.path)) continue;
    seen.add(item.path);
    const skel = readBoundedSkeleton(s.root, item.path, perFileMaxChars);
    if (!skel) {
      overflowDropped.push({ path: item.path, role: item.role, reason: 'unreadable_or_too_large' });
      continue;
    }
    if (usedTokens + skel.estimated_tokens > budget) {
      overflowDropped.push({ path: item.path, role: item.role, reason: 'budget_exhausted' });
      continue;
    }
    usedTokens += skel.estimated_tokens;
    includedFiles.push({ ...skel, role: item.role });
  }

  let dedupInfo = null;
  if (includedFiles.length > 1) {
    const dedup = deduplicateContextFragments(
      includedFiles.map((f) => ({ id: f.path, range: 'skeleton', content: f.skeleton }))
    );
    if (dedup.deduplicated_count > 0) {
      for (let i = 0; i < includedFiles.length; i++) {
        includedFiles[i].skeleton = dedup.fragments[i].content;
        includedFiles[i].deduplicated = dedup.fragments[i].deduplicated;
      }
      dedupInfo = { deduplicated_count: dedup.deduplicated_count, saved_pct: dedup.saved_pct };
    }
  }

  const packet = {
    workspace_id: s.wsId,
    revision: s.revision,
    git_head: s.git,
    read_only: true,
    cache_hit: false,
    classification,
    constraints: {
      workspace_authorized: true,
      budget_tokens: budget,
      estimated_local_tokens: usedTokens,
      token_note: 'Local byte/4 budget estimate only; not model billing tokens.',
    },
    checkpoint: continuity ? {
      task_summary: continuity.task_summary || null,
      next_steps: continuity.next_steps || [],
      decisions: continuity.decisions || [],
    } : null,
    files: includedFiles,
    overflow_dropped: overflowDropped,
    deduplication: dedupInfo,
  };

  if (assemblyCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = assemblyCache.keys().next().value;
    if (firstKey) assemblyCache.delete(firstKey);
  }
  assemblyCache.set(key, packet);
  return packet;
}
