import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { scanConversationHistory } from './conversations.mjs';
import { discoverSkills } from './skill-discovery.mjs';
import { inspectInstructionDrift } from './instruction-drift.mjs';

const SECRET_RE = /(?:password|passwd|api[ _-]?key|(?:access[_-]?|refresh[_-]?)?token|cookie|authorization|private[_-]?key|secret)\s*[:=]|\bBearer\s+[A-Za-z0-9._~-]{8,}|\bgh[pousr]_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{12,}|\bAKIA[0-9A-Z]{16}\b/i;

function estTokens(text) {
  return text ? Math.max(1, Math.ceil(String(text).length / 4)) : 0;
}

/**
 * Extracts provenance-tagged, workspace-isolated context intelligence from
 * legally accessible local Antigravity & PILAH data sources (strictly read-only).
 */
export function gatherContextIntelligence({
  store = null,
  workspaceId = null,
  workspaceRoot,
  dataDirPath = null,
  query = '',
  maxTokens = 1000,
  staleAfterDays = 14
} = {}) {
  if (!workspaceRoot || typeof workspaceRoot !== 'string') {
    throw new Error('workspaceRoot is required');
  }

  const items = [];
  const seenHashes = new Set();
  const nowMs = Date.now();
  const staleCutoffMs = staleAfterDays * 86400 * 1000;
  const queryTerms = String(query || '').toLowerCase().split(/\s+/).filter(w => w.length >= 2);

  const pushItem = ({ category, text, source, timestamp = null, verified = false, baseConfidence = 0.7 }) => {
    if (!text || typeof text !== 'string') return;
    const clean = text.trim();
    if (!clean || SECRET_RE.test(clean)) return;
    const hash = createHash('sha256').update(`${category}:${clean}`).digest('hex').slice(0, 12);
    if (seenHashes.has(hash)) return;
    seenHashes.add(hash);

    const tsMs = timestamp ? Date.parse(timestamp) : NaN;
    const ageMs = Number.isFinite(tsMs) ? Math.max(0, nowMs - tsMs) : 0;
    const stale = Number.isFinite(tsMs) && ageMs > staleCutoffMs;

    let relevance = 0.5;
    if (queryTerms.length) {
      const lower = clean.toLowerCase();
      const hits = queryTerms.filter(t => lower.includes(t)).length;
      relevance = hits > 0 ? Math.min(1, 0.5 + (hits / queryTerms.length) * 0.5) : 0.2;
    }

    const confidence = Math.round(Math.max(0.1, (verified ? 0.95 : baseConfidence) - (stale ? 0.25 : 0)) * 100) / 100;
    items.push({
      id: hash,
      category,
      text: clean.slice(0, 260),
      source,
      timestamp: timestamp || null,
      verified,
      stale,
      confidence,
      relevance,
      tokens_est: estTokens(clean.slice(0, 260))
    });
  };

  // 1. Workspace instructions (verified on disk)
  try {
    const drift = inspectInstructionDrift(workspaceRoot);
    for (const f of drift.files || []) {
      pushItem({
        category: 'instruction',
        text: `Active instruction file ${f.path} (${f.lines} lines, grade ${f.quality?.grade || 'A'})`,
        source: f.path,
        timestamp: new Date().toISOString(),
        verified: true,
        baseConfidence: 0.95
      });
    }
  } catch {}

  // 2. Persisted PILAH tasks, confirmed decisions, and verification verdicts
  if (store && workspaceId) {
    try {
      const tasks = store.all(
        'SELECT id, goal, status, phase, updated_at FROM tasks WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 8',
        workspaceId
      );
      for (const t of tasks) {
        const cp = store.get('SELECT decisions_json, source_revision FROM task_checkpoints WHERE task_id = ? ORDER BY sequence DESC LIMIT 1', t.id);
        const rev = store.get('SELECT verdict, created_at FROM task_reviews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1', t.id);
        const isVerified = rev?.verdict === 'PASS';
        pushItem({
          category: 'task_history',
          text: `Task [${t.status}/${t.phase}]: ${t.goal}${rev ? ` (Audit: ${rev.verdict})` : ''}`,
          source: `pilah.sqlite:tasks/${t.id.slice(0, 8)}`,
          timestamp: t.updated_at,
          verified: isVerified,
          baseConfidence: 0.85
        });
        if (cp?.decisions_json) {
          for (const d of JSON.parse(cp.decisions_json)) {
            pushItem({
              category: 'decision',
              text: d,
              source: `pilah.sqlite:checkpoint/${t.id.slice(0, 8)}`,
              timestamp: t.updated_at,
              verified: isVerified,
              baseConfidence: 0.88
            });
          }
        }
      }
    } catch {}
  }

  // 3. Discovered skills metadata (workspace & user roots, read-only)
  try {
    const catalog = discoverSkills({ workspace: workspaceRoot });
    for (const s of (catalog.skills || []).slice(0, 20)) {
      pushItem({
        category: 'skill',
        text: `Skill "${s.name}" (${s.source}): ${s.description || s.summary || 'available'}`,
        source: s.path || s.source,
        verified: true,
        baseConfidence: 0.9
      });
    }
  } catch {}

  // 4. Read-only local Antigravity conversation metadata (metadata-only, no raw private prompts)
  if (dataDirPath && fs.existsSync(dataDirPath)) {
    try {
      const history = scanConversationHistory({ dataDirPath, limit: 5, onlyLatest: false });
      for (const c of history.recent_conversations || []) {
        pushItem({
          category: 'session_metadata',
          text: `Recent session ${c.short_id} (${c.model || 'Gemini'}, ${c.user_turns || 0} turns)`,
          source: 'antigravity:local_metadata',
          timestamp: c.updated_at || null,
          verified: false,
          baseConfidence: 0.75
        });
      }
    } catch {}
  }

  // Sort by (verified desc, stale asc, relevance*confidence desc) and pack within maxTokens
  items.sort((a, b) => {
    if (a.stale !== b.stale) return a.stale ? 1 : -1;
    const scoreA = a.relevance * a.confidence;
    const scoreB = b.relevance * b.confidence;
    return scoreB - scoreA;
  });

  const selected = [];
  let usedTokens = 0;
  let omittedForBudget = 0;
  for (const item of items) {
    if (usedTokens + item.tokens_est <= maxTokens) {
      selected.push(item);
      usedTokens += item.tokens_est;
    } else {
      omittedForBudget++;
    }
  }

  return {
    schema: 'pilah-context-intelligence-v1',
    workspace_root: path.basename(workspaceRoot),
    selected,
    total_candidates: items.length,
    omitted_for_budget: omittedForBudget,
    estimated_tokens: usedTokens,
    budget_tokens: maxTokens,
    privacy_posture: 'read_only_local_metadata_and_workspace_verified_only'
  };
}
