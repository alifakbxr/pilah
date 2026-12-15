import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isSafeRelative, shouldIgnore, safeFile, debugLog } from './security.mjs';
import { normalizeRelPath } from './graph.mjs';

const require = createRequire(import.meta.url);
let cachedDatabaseSync = null;

function getDatabaseSync() {
  if (!cachedDatabaseSync) {
    cachedDatabaseSync = require('node:sqlite').DatabaseSync;
  }
  return cachedDatabaseSync;
}

const FILE_PATH_RE = /(?:^|[\s`'"(,;])((?:\.[/\\])?[\p{L}\p{N}_@.-]+(?:[/\\][\p{L}\p{N}_@.-]+)*\.[a-zA-Z][a-zA-Z0-9]{0,9})(?=$|[\s`'".,;:)\]])/gu;

/**
 * Extract safe, existing relative file paths explicitly mentioned in userInput.
 * Never persists raw user input; rejects path traversal, ignored paths, and symlinks.
 */
export function extractTargetPathsFromPrompt(userInput, workspaceRoot, maxPaths = 8) {
  if (typeof userInput !== 'string' || !userInput || typeof workspaceRoot !== 'string' || !workspaceRoot) {
    return [];
  }
  const found = [];
  const seen = new Set();
  FILE_PATH_RE.lastIndex = 0;
  let match;
  while ((match = FILE_PATH_RE.exec(userInput)) !== null) {
    if (found.length >= maxPaths) break;
    const raw = match[1];
    if (!raw || raw.length > 260) continue;
    const rel = normalizeRelPath(raw);
    if (!rel || seen.has(rel) || !isSafeRelative(rel) || shouldIgnore(rel)) continue;
    try {
      const full = safeFile(workspaceRoot, rel);
      const st = fs.lstatSync(full);
      if (st.isFile() && !st.isSymbolicLink()) {
        seen.add(rel);
        found.push(rel);
      }
    } catch {}
  }
  return found;
}

function resolveWorkspaceId(db, workspaceRoot) {
  const candidates = [workspaceRoot];
  try {
    const real = fs.realpathSync(workspaceRoot);
    if (real && real !== workspaceRoot) candidates.push(real);
  } catch {}
  for (const root of candidates) {
    const row = db.prepare('SELECT id FROM workspaces WHERE canonical_path = ?').get(root);
    if (row?.id) return row.id;
  }
  return null;
}

/**
 * Synchronously compute bounded reverse-import blast radius directly inside
 * PreInvocation hook without triggering 2-turn lazy-MCP schema discovery.
 *
 * Lazily loads `node:sqlite` ONLY when targets exist AND `pilah.sqlite` exists,
 * preserving zero-sqlite cold start for all routine/trivial hook events.
 */
export function computeInlineHookImpact({
  workspaceRoot,
  baseDir,
  changedFiles = [],
  userInput = '',
  depth = 5,
} = {}) {
  if (!workspaceRoot || !baseDir) return { status: 'no_workspace' };

  const normalizedChanged = [];
  const seen = new Set();
  for (const raw of Array.isArray(changedFiles) ? changedFiles : []) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const rel = normalizeRelPath(raw.trim());
    if (!rel || seen.has(rel) || !isSafeRelative(rel) || shouldIgnore(rel)) continue;
    seen.add(rel);
    normalizedChanged.push(rel);
    if (normalizedChanged.length >= 16) break;
  }

  const promptTargets = extractTargetPathsFromPrompt(userInput, workspaceRoot, Math.max(0, 16 - normalizedChanged.length));
  for (const rel of promptTargets) {
    if (!seen.has(rel)) {
      seen.add(rel);
      normalizedChanged.push(rel);
    }
  }

  if (normalizedChanged.length === 0) {
    return { status: 'no_targets' };
  }

  const dbPath = path.join(baseDir, 'pilah.sqlite');
  if (!fs.existsSync(dbPath)) {
    return { status: 'no_index', targets: normalizedChanged };
  }

  let db = null;
  try {
    const DatabaseSync = getDatabaseSync();
    db = new DatabaseSync(dbPath, { readOnly: true });
    const wsId = resolveWorkspaceId(db, workspaceRoot);
    if (!wsId) {
      return { status: 'workspace_unindexed', targets: normalizedChanged };
    }

    const checkFileStmt = db.prepare('SELECT bytes FROM files WHERE workspace_id = ? AND path = ?');
    const indexedTargets = [];
    let stale = false;
    for (const rel of normalizedChanged) {
      const row = checkFileStmt.get(wsId, rel);
      if (!row) continue;
      indexedTargets.push(rel);
      try {
        const st = fs.statSync(safeFile(workspaceRoot, rel));
        if (Number.isFinite(row.bytes) && st.size !== row.bytes) stale = true;
      } catch {
        stale = true;
      }
    }
    if (indexedTargets.length === 0) {
      return { status: 'targets_unindexed', targets: normalizedChanged };
    }

    const cappedDepth = Math.min(6, Math.max(1, Number(depth) || 5));
    const targetIds = new Set(indexedTargets.map((p) => 'file:' + p));
    const queue = indexedTargets.map((p) => ({ id: 'file:' + p, depth: 0 }));
    const visited = new Map();
    const directImporters = new Set();
    const barrelFiles = new Set();
    const barrelConsumers = new Set();
    const transitiveConsumers = new Set();
    const testPaths = new Set();

    const edgeStmt = db.prepare(
      "SELECT source, target, kind, basis FROM edges WHERE workspace_id = ? AND target = ? AND kind IN ('IMPORTS', 'MAY_TEST') ORDER BY CASE kind WHEN 'IMPORTS' THEN 0 ELSE 1 END LIMIT 250"
    );

    let head = 0;
    let truncated = false;
    while (head < queue.length && visited.size < 350) {
      const cur = queue[head++];
      if (visited.has(cur.id) && visited.get(cur.id) <= cur.depth) continue;
      visited.set(cur.id, cur.depth);
      if (cur.depth >= cappedDepth) continue;

      const rels = edgeStmt.all(wsId, cur.id);
      if (rels.length === 250) truncated = true;

      for (const e of rels) {
        if (!e.source.startsWith('file:') || !e.target.startsWith('file:')) continue;
        const srcRel = e.source.slice(5);
        if (e.kind === 'MAY_TEST') {
          testPaths.add(srcRel);
          if (!visited.has(e.source)) visited.set(e.source, cur.depth + 1);
          continue;
        }
        if (e.kind === 'IMPORTS' && !targetIds.has(e.source)) {
          if (e.basis === 'barrel-reexport') barrelFiles.add(srcRel);
          if (cur.depth === 0) {
            directImporters.add(srcRel);
          } else {
            if (barrelFiles.has(cur.id.slice(5))) {
              barrelConsumers.add(srcRel);
            } else {
              transitiveConsumers.add(srcRel);
            }
          }
        }
        if (!visited.has(e.source) && queue.length < 1000) {
          queue.push({ id: e.source, depth: cur.depth + 1 });
        } else if (queue.length >= 1000) {
          truncated = true;
        }
      }
    }
    if (head < queue.length) truncated = true;

    // Identify test nodes among visited importers too
    const visitedIds = [...visited.keys()].filter((id) => !targetIds.has(id));
    if (visitedIds.length > 0) {
      for (let i = 0; i < visitedIds.length; i += 100) {
        const chunk = visitedIds.slice(i, i + 100);
        const ph = chunk.map(() => '?').join(',');
        const rows = db
          .prepare(`SELECT file_path FROM nodes WHERE workspace_id = ? AND kind = 'test' AND id IN (${ph})`)
          .all(wsId, ...chunk);
        for (const r of rows) {
          if (r.file_path) testPaths.add(r.file_path);
        }
      }
    }

    const directSorted = [...directImporters].filter((p) => !testPaths.has(p)).sort();
    const barrelSorted = [...barrelConsumers].filter((p) => !testPaths.has(p) && !directImporters.has(p)).sort();
    const transitiveSorted = [...transitiveConsumers]
      .filter((p) => !testPaths.has(p) && !directImporters.has(p) && !barrelConsumers.has(p))
      .sort();
    const testsSorted = [...testPaths].sort();
    const affectedTotal = directSorted.length + barrelSorted.length + transitiveSorted.length;

    return {
      status: 'ok',
      targets: indexedTargets,
      directImporters: directSorted,
      barrelConsumers: barrelSorted,
      transitiveConsumers: transitiveSorted,
      affectedTotal,
      relatedTests: testsSorted,
      relatedTestsTotal: testsSorted.length,
      hasMultiHop: barrelSorted.length > 0 || transitiveSorted.length > 0,
      stale,
      truncated,
      depth: cappedDepth,
    };
  } catch (error) {
    debugLog('hook_impact', error);
    return { status: 'error', targets: normalizedChanged };
  } finally {
    try { db?.close(); } catch {}
  }
}

function formatList(items, limit) {
  if (!items.length) return '';
  const shown = items.slice(0, limit).join(', ');
  return items.length > limit ? `${shown} (+${items.length - limit} more)` : shown;
}

/**
 * Format compact inline impact guidance so the model receives exact static
 * consumers in 0 extra LLM turns (eliminating lazy-MCP schema discovery tax).
 */
export function formatInlineImpactMessage(impact, { critical = false } = {}) {
  if (!impact || impact.status !== 'ok') return null;

  if (impact.affectedTotal === 0 && impact.relatedTestsTotal === 0) {
    if (!critical) return null;
    return `[PILAH:CRITICAL] Indexed target(s) (${formatList(impact.targets, 3)}) have 0 reverse importers; verify security/migration invariants natively and use pilah_verify only for formal acceptance reports.`;
  }

  const parts = [
    critical ? '[PILAH:CRITICAL:IMPACT]' : '[PILAH:IMPACT]',
    `targets=${formatList(impact.targets, 3)}`,
  ];
  if (impact.directImporters.length > 0) {
    parts.push(`direct(${impact.directImporters.length})=${formatList(impact.directImporters, 6)}`);
  }
  const multiHop = [...impact.barrelConsumers, ...impact.transitiveConsumers];
  if (multiHop.length > 0) {
    parts.push(`transitive(${multiHop.length})=${formatList(multiHop, 6)}`);
  }
  if (impact.relatedTests.length > 0) {
    parts.push(`tests(${impact.relatedTestsTotal})=${formatList(impact.relatedTests, 4)}`);
  }
  parts.push(
    ...(impact.stale ? ['stale_index=true (verify if imports changed)'] : []),
    critical
      ? 'Precomputed inline (0 pilah_impact MCP calls needed); use pilah_verify only for formal reports.'
      : 'Precomputed inline (0 pilah_impact MCP calls needed).'
  );
  return parts.join(' | ');
}

function sanitizeInlineMarkdownCode(text) {
  return String(text || '').replace(/[`\r\n]/g, '');
}

/**
 * Format compact, user-visible inline markdown for Antigravity's host-documented
 * `systemMessage.metadata.user_markdown` field.
 */
export function formatInlineUserMarkdown(impact, { complexity = 'COMPLEX', critical = false } = {}) {
  const badge = critical || complexity === 'CRITICAL' ? 'CRITICAL' : sanitizeInlineMarkdownCode(complexity || 'COMPLEX');
  if (impact && impact.status === 'ok') {
    const targets = sanitizeInlineMarkdownCode(formatList(impact.targets || [], 2));
    if (impact.affectedTotal === 0 && impact.relatedTestsTotal === 0) {
      return `**PILAH** · \`${badge}\` · Inline guard active (0 MCP calls): \`${targets}\` (0 reverse importers)`;
    }
    const multiCount = (impact.barrelConsumers?.length || 0) + (impact.transitiveConsumers?.length || 0);
    const stats = [];
    if (impact.directImporters?.length) stats.push(`${impact.directImporters.length} direct`);
    if (multiCount) stats.push(`${multiCount} transitive`);
    if (impact.relatedTestsTotal) stats.push(`${impact.relatedTestsTotal} test${impact.relatedTestsTotal === 1 ? '' : 's'}`);
    return `**PILAH** · \`${badge}\` · Inline impact (0 MCP calls): \`${targets}\` → ${stats.join(', ')}${impact.stale ? ' _(stale index)_' : ''}`;
  }
  return critical || complexity === 'CRITICAL'
    ? `**PILAH** · \`CRITICAL\` · Security/migration guard active`
    : `**PILAH** · \`${badge}\` · Cross-file dependency guard active`;
}
