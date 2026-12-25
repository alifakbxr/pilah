import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dataDir, sha256 } from './security.mjs';

const QUOTA_FILE = 'quota-telemetry.json';
const MAX_ENTRIES = 100;
const MAX_BYTES = 256 * 1024;

function atomicWriteJson(target, value) {
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const dirStat = fs.lstatSync(dir);
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) throw new Error('Unsafe quota telemetry directory');
  const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n');
  if (bytes.length > MAX_BYTES) throw new Error('Quota telemetry file exceeds 256 KiB limit');
  let fd = null;
  try {
    try {
      const st = fs.lstatSync(target);
      if (st.isSymbolicLink() || !st.isFile()) throw new Error('Unsafe quota telemetry file');
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    fs.writeFileSync(fd, bytes);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(temp, target);
  } finally {
    if (fd !== null) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch {}
  }
}

export function parseAgyUsageJson(raw) {
  const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const groups = obj?.command?.data?.groups;
  if (!Array.isArray(groups)) throw new Error('Invalid agy usage JSON: missing command.data.groups');
  return groups.map(g => {
    const buckets = Array.isArray(g.buckets) ? g.buckets : [];
    const weekly = buckets.find(b => b.window === 'weekly' || /weekly/i.test(b.id || b.name || ''));
    const fiveHour = buckets.find(b => b.window === '5h' || /5[-_\s]?h/i.test(b.id || b.name || ''));
    const aiCredits = buckets.find(b => /credit/i.test(b.id || b.name || b.window || ''));
    return {
      group: String(g.name || 'unknown'),
      description: String(g.description || ''),
      weekly_remaining_pct: typeof weekly?.remaining_fraction === 'number'
        ? Number((weekly.remaining_fraction * 100).toFixed(6))
        : null,
      weekly_reset_time: weekly?.reset_time || null,
      five_hour_remaining_pct: typeof fiveHour?.remaining_fraction === 'number'
        ? Number((fiveHour.remaining_fraction * 100).toFixed(6))
        : null,
      five_hour_reset_time: fiveHour?.reset_time || null,
      ai_credits_remaining: typeof aiCredits?.remaining_amount === 'number'
        ? aiCredits.remaining_amount
        : (typeof aiCredits?.remaining_fraction === 'number' ? Number((aiCredits.remaining_fraction * 100).toFixed(6)) : null)
    };
  });
}

export function captureLiveAgyUsage() {
  const res = spawnSync('agy', ['usage', '--json'], { encoding: 'utf8', timeout: 15000 });
  if (res.status !== 0) {
    throw new Error(`agy usage --json failed (exit ${res.status}): ${res.stderr || res.stdout || ''}`);
  }
  return parseAgyUsageJson(res.stdout);
}

export function computeQuotaEfficiency({
  weeklyBefore = null,
  weeklyAfter = null,
  fiveHourBefore = null,
  fiveHourAfter = null,
  weeklyResetBefore = null,
  weeklyResetAfter = null,
  fiveHourResetBefore = null,
  fiveHourResetAfter = null,
  acceptedTasks = 0,
  uncachedInputTokens = null,
  cacheReadTokens = null,
  repeatedToolEvents = null,
  totalToolEvents = null,
  startingContextTokens = null,
  endingContextTokens = null
} = {}) {
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const wB = num(weeklyBefore), wA = num(weeklyAfter);
  const fB = num(fiveHourBefore), fA = num(fiveHourAfter);

  const weeklyReset = (wB !== null && wA !== null && wA > wB) ||
    (typeof weeklyResetBefore === 'string' && typeof weeklyResetAfter === 'string' && weeklyResetBefore !== weeklyResetAfter);
  const fiveHourReset = (fB !== null && fA !== null && fA > fB) ||
    (typeof fiveHourResetBefore === 'string' && typeof fiveHourResetAfter === 'string' && fiveHourResetBefore !== fiveHourResetAfter);

  const weeklyDelta = weeklyReset
    ? 'RESET'
    : ((wB !== null && wA !== null) ? Number((wB - wA).toFixed(6)) : 'UNKNOWN');
  const fiveHourDelta = fiveHourReset
    ? 'RESET'
    : ((fB !== null && fA !== null) ? Number((fB - fA).toFixed(6)) : 'UNKNOWN');

  const tasks = Number.isInteger(acceptedTasks) && acceptedTasks > 0 ? acceptedTasks : 0;
  const usableWeeklyDelta = typeof weeklyDelta === 'number' && weeklyDelta > 0 ? weeklyDelta : null;

  const acceptedTaskEfficiency = (tasks > 0 && usableWeeklyDelta !== null)
    ? Number((tasks / usableWeeklyDelta).toFixed(4))
    : null;
  const quotaPerAcceptedTask = (tasks > 0 && usableWeeklyDelta !== null)
    ? Number((usableWeeklyDelta / tasks).toFixed(6))
    : null;

  const uIn = num(uncachedInputTokens), cRead = num(cacheReadTokens);
  const cacheHitRatio = (uIn !== null && cRead !== null && (uIn + cRead) > 0)
    ? Number((cRead / (cRead + uIn)).toFixed(4))
    : null;

  const rep = num(repeatedToolEvents), tot = num(totalToolEvents);
  const toolReworkRatio = (rep !== null && tot !== null && tot > 0)
    ? Number((rep / tot).toFixed(4))
    : null;

  const sCtx = num(startingContextTokens), eCtx = num(endingContextTokens);
  const contextGrowthRatio = (sCtx !== null && eCtx !== null && sCtx > 0)
    ? Number((eCtx / sCtx).toFixed(4))
    : null;

  return {
    weekly_quota_delta: weeklyDelta,
    five_hour_quota_delta: fiveHourDelta,
    accepted_task_efficiency: acceptedTaskEfficiency,
    quota_per_accepted_task: quotaPerAcceptedTask,
    cache_hit_ratio: cacheHitRatio,
    tool_rework_ratio: toolReworkRatio,
    context_growth_ratio: contextGrowthRatio
  };
}

export function readQuotaTelemetry(baseDir = dataDir()) {
  const target = path.join(path.resolve(baseDir), QUOTA_FILE);
  try {
    const st = fs.lstatSync(target);
    if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_BYTES) return { schema: 'pilah-quota-telemetry-v1', entries: [], status: 'invalid' };
    const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
    if (parsed?.schema !== 'pilah-quota-telemetry-v1' || !Array.isArray(parsed.entries)) {
      return { schema: 'pilah-quota-telemetry-v1', entries: [], status: 'invalid' };
    }
    return parsed;
  } catch (err) {
    if (err?.code === 'ENOENT') return { schema: 'pilah-quota-telemetry-v1', entries: [] };
    return { schema: 'pilah-quota-telemetry-v1', entries: [], status: 'corrupted' };
  }
}

export function recordQuotaSnapshot(baseDir = dataDir(), entry = {}) {
  const current = readQuotaTelemetry(baseDir);
  if (current.status === 'corrupted' || current.status === 'invalid') {
    throw new Error(`Refusing to overwrite ${current.status} quota telemetry file`);
  }
  const validPhases = new Set(['before', 'after', 'point']);
  const validConfidence = new Set(['official_cli', 'manual_user_reported', 'unavailable']);
  const inferredConfidence = validConfidence.has(entry.measurementConfidence)
    ? entry.measurementConfidence
    : (entry.source === 'agy_usage_json' ? 'official_cli' : (typeof entry.weeklyRemainingPct === 'number' || typeof entry.fiveHourRemainingPct === 'number' ? 'manual_user_reported' : 'unavailable'));
  const localMetrics = entry.localMetrics && typeof entry.localMetrics === 'object' && !Array.isArray(entry.localMetrics)
    ? {
        cli_invocations: Number.isInteger(entry.localMetrics.cli_invocations) ? entry.localMetrics.cli_invocations : null,
        hook_invocations: Number.isInteger(entry.localMetrics.hook_invocations) ? entry.localMetrics.hook_invocations : null,
        local_duration_ms: typeof entry.localMetrics.local_duration_ms === 'number' ? entry.localMetrics.local_duration_ms : null,
        context_bytes: Number.isInteger(entry.localMetrics.context_bytes) ? entry.localMetrics.context_bytes : null,
        output_bytes: Number.isInteger(entry.localMetrics.output_bytes) ? entry.localMetrics.output_bytes : null,
        retries: Number.isInteger(entry.localMetrics.retries) ? entry.localMetrics.retries : null,
      }
    : null;
  const sanitized = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    task_id: typeof entry.taskId === 'string' && entry.taskId.trim() ? entry.taskId.trim().slice(0, 80) : null,
    phase: validPhases.has(entry.phase) ? entry.phase : 'point',
    measurement_confidence: inferredConfidence,
    account_hash: entry.accountLabel ? sha256(String(entry.accountLabel)).slice(0, 16) : 'default',
    plan_tier: typeof entry.planTier === 'string' ? entry.planTier.slice(0, 32) : 'unknown',
    model: typeof entry.model === 'string' ? entry.model.slice(0, 80) : null,
    effort: typeof entry.effort === 'string' ? entry.effort.slice(0, 24) : null,
    conversation_hash: entry.conversationId ? sha256(String(entry.conversationId)).slice(0, 16) : null,
    model_group: typeof entry.modelGroup === 'string' ? entry.modelGroup.slice(0, 64) : 'Gemini Models',
    weekly_remaining_pct: typeof entry.weeklyRemainingPct === 'number' ? entry.weeklyRemainingPct : null,
    weekly_reset_time: typeof entry.weeklyResetTime === 'string' ? entry.weeklyResetTime.slice(0, 40) : null,
    five_hour_remaining_pct: typeof entry.fiveHourRemainingPct === 'number' ? entry.fiveHourRemainingPct : null,
    five_hour_reset_time: typeof entry.fiveHourResetTime === 'string' ? entry.fiveHourResetTime.slice(0, 40) : null,
    ai_credits_remaining: typeof entry.aiCreditsRemaining === 'number' ? entry.aiCreditsRemaining : null,
    uncached_input_tokens: typeof entry.uncachedInputTokens === 'number' ? entry.uncachedInputTokens : null,
    cache_read_tokens: typeof entry.cacheReadTokens === 'number' ? entry.cacheReadTokens : null,
    output_tokens: typeof entry.outputTokens === 'number' ? entry.outputTokens : null,
    thinking_tokens: typeof entry.thinkingTokens === 'number' ? entry.thinkingTokens : null,
    accepted_tasks: Number.isInteger(entry.acceptedTasks) ? entry.acceptedTasks : 0,
    local_metrics: localMetrics,
    source: typeof entry.source === 'string' ? entry.source.slice(0, 32) : 'manual'
  };

  const nextEntries = [sanitized, ...current.entries].slice(0, MAX_ENTRIES);
  atomicWriteJson(path.join(path.resolve(baseDir), QUOTA_FILE), {
    schema: 'pilah-quota-telemetry-v1',
    entries: nextEntries
  });
  return sanitized;
}

export function summarizeQuotaByAccountAndGroup(baseDir = dataDir()) {
  const { entries } = readQuotaTelemetry(baseDir);
  const buckets = new Map();
  for (const e of entries) {
    const key = `${e.account_hash}:${e.plan_tier}:${e.model_group}`;
    if (!buckets.has(key)) {
      buckets.set(key, {
        account_hash: e.account_hash,
        plan_tier: e.plan_tier,
        model_group: e.model_group,
        snapshots: []
      });
    }
    buckets.get(key).snapshots.push(e);
  }

  const summaries = [];
  for (const b of buckets.values()) {
    const ordered = [...b.snapshots].sort((a, c) => Date.parse(a.timestamp) - Date.parse(c.timestamp));
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const totalAccepted = ordered.reduce((s, x) => s + (x.accepted_tasks || 0), 0);
    const metrics = computeQuotaEfficiency({
      weeklyBefore: first?.weekly_remaining_pct,
      weeklyAfter: last?.weekly_remaining_pct,
      fiveHourBefore: first?.five_hour_remaining_pct,
      fiveHourAfter: last?.five_hour_remaining_pct,
      weeklyResetBefore: first?.weekly_reset_time,
      weeklyResetAfter: last?.weekly_reset_time,
      fiveHourResetBefore: first?.five_hour_reset_time,
      fiveHourResetAfter: last?.five_hour_reset_time,
      acceptedTasks: totalAccepted,
      uncachedInputTokens: last?.uncached_input_tokens,
      cacheReadTokens: last?.cache_read_tokens
    });
    summaries.push({
      account_hash: b.account_hash,
      plan_tier: b.plan_tier,
      model_group: b.model_group,
      snapshot_count: ordered.length,
      latest_weekly_remaining_pct: last?.weekly_remaining_pct ?? null,
      latest_five_hour_remaining_pct: last?.five_hour_remaining_pct ?? null,
      metrics
    });
  }
  return {
    schema: 'pilah-quota-summary-v1',
    total_snapshots: entries.length,
    pools: summaries
  };
}

/**
 * Compare explicit before/after official quota snapshots associated with a task_id,
 * strictly separating locally observable metrics from official user-visible quota metrics.
 */
export function compareTaskQuotaSnapshots(baseDir = dataDir(), taskId = null) {
  if (typeof taskId !== 'string' || !taskId.trim()) {
    throw new Error('taskId is required to compare task quota snapshots');
  }
  const id = taskId.trim();
  const { entries } = readQuotaTelemetry(baseDir);
  const matching = entries
    .filter(e => e.task_id === id)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const before = matching.find(e => e.phase === 'before') || null;
  const after = [...matching].reverse().find(e => e.phase === 'after') || null;
  const hasOfficial = Boolean(
    before && after &&
    (typeof before.weekly_remaining_pct === 'number' || typeof before.five_hour_remaining_pct === 'number') &&
    (typeof after.weekly_remaining_pct === 'number' || typeof after.five_hour_remaining_pct === 'number')
  );

  const officialMetrics = hasOfficial
    ? {
        status: 'available',
        model: after.model || before.model || null,
        effort: after.effort || before.effort || null,
        plan_tier: after.plan_tier || before.plan_tier || 'unknown',
        model_group: after.model_group || before.model_group || 'Gemini Models',
        before_timestamp: before.timestamp,
        after_timestamp: after.timestamp,
        measurement_confidence: before.measurement_confidence === 'official_cli' && after.measurement_confidence === 'official_cli'
          ? 'official_cli'
          : 'manual_user_reported',
        ...computeQuotaEfficiency({
          weeklyBefore: before.weekly_remaining_pct,
          weeklyAfter: after.weekly_remaining_pct,
          fiveHourBefore: before.five_hour_remaining_pct,
          fiveHourAfter: after.five_hour_remaining_pct,
          weeklyResetBefore: before.weekly_reset_time,
          weeklyResetAfter: after.weekly_reset_time,
          fiveHourResetBefore: before.five_hour_reset_time,
          fiveHourResetAfter: after.five_hour_reset_time,
          acceptedTasks: after.accepted_tasks || 0,
        }),
        ai_credits_delta: (typeof before.ai_credits_remaining === 'number' && typeof after.ai_credits_remaining === 'number')
          ? Number((before.ai_credits_remaining - after.ai_credits_remaining).toFixed(4))
          : null,
      }
    : {
        status: 'official_quota_unavailable',
        reason: !before || !after
          ? 'Missing explicit before and/or after quota snapshot for this task.'
          : 'Recorded snapshots contain no official weekly or 5-hour quota readings.',
        measurement_confidence: 'unavailable',
      };

  return {
    schema: 'pilah-task-quota-comparison-v1',
    task_id: id,
    snapshots_found: matching.length,
    official_quota_metrics: officialMetrics,
    locally_observable_metrics: after?.local_metrics || before?.local_metrics || null,
    note: 'Official quota metrics are strictly separated from local execution metrics; local token estimates never imply official quota savings.',
  };
}
