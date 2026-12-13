/**
 * PILAH Efficiency Engine (P0/P2)
 * Deterministic, local-first cost attribution, prompt-cache awareness,
 * repeated-read detection, and Observe -> Attribute -> Diagnose -> Recommend -> Verify -> Learn loop.
 * Never fabricates telemetry and never invokes background LLM calls.
 */

import { getModelProfile } from './tokens.mjs';

const VALID_PROFILES = new Set(['minimal', 'standard', 'advanced', 'intensive']);

export function analyzeCacheAndEfficiency({
  inputTokens = null,
  cacheReadTokens = null,
  outputTokens = null,
  lastTurnInputTokens = null,
  lastTurnCacheReadTokens = null,
  idleSeconds = null,
  repeatedReads = 0,
  mcpCalls = 0,
  workerCount = 0,
  skillsLoaded = 0,
  verificationPassed = null,
  model = null,
  loopGuard = null,
  maskedTokensSaved = 0,
} = {}) {
  const modelProfile = model ? getModelProfile(model) : null;
  const hasCumulative = Number.isFinite(inputTokens) && Number.isFinite(cacheReadTokens) && (inputTokens + cacheReadTokens) > 0;
  const cumulativeDenom = hasCumulative ? inputTokens + cacheReadTokens : 0;
  const cumulativeCacheHitRate = hasCumulative ? Number((cacheReadTokens / cumulativeDenom).toFixed(4)) : null;

  const hasLastTurn = Number.isFinite(lastTurnInputTokens) && Number.isFinite(lastTurnCacheReadTokens) && (lastTurnInputTokens + lastTurnCacheReadTokens) > 0;
  const lastTurnDenom = hasLastTurn ? lastTurnInputTokens + lastTurnCacheReadTokens : 0;
  const latestTurnCacheHitRate = hasLastTurn ? Number((lastTurnCacheReadTokens / lastTurnDenom).toFixed(4)) : null;

  const activeHitRate = latestTurnCacheHitRate ?? cumulativeCacheHitRate;
  const idleKnown = Number.isFinite(idleSeconds) && idleSeconds >= 0;
  const warmCacheActive = activeHitRate !== null && activeHitRate >= 0.4 && (!idleKnown || idleSeconds < 55);
  const cacheTtlRisk = idleKnown && idleSeconds >= 55 && activeHitRate !== null && activeHitRate >= 0.3;

  const diagnoses = [];
  const recommendations = [];
  const plainLanguage = [];

  if (warmCacheActive) {
    plainLanguage.push(`Warm prompt cache active (${Math.round(activeHitRate * 100)}% hit rate): avoid resetting the conversation unnecessarily.`);
    recommendations.push({
      code: 'preserve_warm_cache',
      priority: 'high',
      message: 'Keep current session continuity while prompt cache is warm to avoid cold-cache re-upload cost.'
    });
  } else if (cacheTtlRisk) {
    diagnoses.push({
      code: 'cache_ttl_idle_warning',
      severity: 'medium',
      detail: `Idle duration (${Math.round(idleSeconds)}s) may have expired the prompt cache prefix.`
    });
    plainLanguage.push(`Session was idle for ${Math.round(idleSeconds)}s; prompt cache may need re-warming on the next turn.`);
  }

  if (repeatedReads >= 2) {
    diagnoses.push({
      code: 'repeated_file_reads',
      severity: repeatedReads >= 5 ? 'high' : 'medium',
      detail: `Detected ${repeatedReads} repeated file reads.`
    });
    recommendations.push({
      code: 'use_context_slice_or_skeleton',
      priority: 'medium',
      message: 'Reuse already-read symbol/skeleton context instead of re-reading full files.'
    });
    plainLanguage.push(`Detected ${repeatedReads} repeated file reads; targeted context slicing can reduce redundant input.`);
  }

  if (workerCount === 0) {
    plainLanguage.push('This task used direct execution instead of parallel agents.');
  } else {
    plainLanguage.push(`Delegated to ${workerCount} worker${workerCount === 1 ? '' : 's'} with coordination overhead.`);
  }

  if (skillsLoaded > 0) {
    plainLanguage.push(`${skillsLoaded} relevant skill${skillsLoaded === 1 ? ' was' : 's were'} loaded.`);
  }

  if (mcpCalls === 0) {
    plainLanguage.push('PILAH avoided unnecessary MCP calls and kept execution native-first.');
  }

  if (!hasCumulative && !hasLastTurn) {
    plainLanguage.push('The context/cache report is unavailable for this session.');
  }

  if (loopGuard?.loop_detected) {
    diagnoses.push({
      code: loopGuard.loop_type || 'tool_loop_detected',
      severity: 'high',
      detail: loopGuard.recommendation || 'Detected repetitive tool execution loop.'
    });
    plainLanguage.push(loopGuard.recommendation || 'Detected repetitive tool call loop.');
  }

  return {
    measured: {
      input_tokens: Number.isFinite(inputTokens) ? inputTokens : null,
      cache_read_tokens: Number.isFinite(cacheReadTokens) ? cacheReadTokens : null,
      output_tokens: Number.isFinite(outputTokens) ? outputTokens : null,
      uncached_input_tokens: Number.isFinite(inputTokens) ? inputTokens : null,
    },
    derived: {
      cumulative_cache_hit_rate: cumulativeCacheHitRate,
      latest_turn_cache_hit_rate: latestTurnCacheHitRate,
      warm_cache_active: warmCacheActive,
      cache_ttl_risk: cacheTtlRisk,
      handoff_policy: warmCacheActive ? 'preserve_warm_cache' : 'safe_to_compact_or_handoff',
      repeated_reads: Number(repeatedReads) || 0,
      mcp_calls: Number(mcpCalls) || 0,
      worker_count: Number(workerCount) || 0,
      masked_tokens_saved: Number(maskedTokensSaved) || 0,
      ...(loopGuard ? { loop_guard: loopGuard } : {}),
      ...(modelProfile ? { model_profile: modelProfile } : {}),
    },
    diagnoses,
    recommendations,
    plain_language_summary: plainLanguage,
    loop: {
      observe: hasCumulative || mcpCalls > 0 || repeatedReads > 0 ? 'observed' : 'unavailable',
      attribute: hasCumulative ? 'token_and_cache_attributed' : 'metadata_only',
      diagnose: diagnoses.length > 0 ? `${diagnoses.length}_issue(s)` : 'healthy',
      recommend: recommendations.length > 0 ? recommendations.map(r => r.code) : ['maintain_native_first'],
      verify: verificationPassed === true ? 'verified' : verificationPassed === false ? 'failed' : 'pending',
      learn: 'local_telemetry_updated'
    }
  };
}

export function normalizeEfficiencyProfile(profileOrTier) {
  const raw = String(profileOrTier || '').toLowerCase();
  if (VALID_PROFILES.has(raw)) return raw;
  if (raw === 'small' || raw === 'low') return 'minimal';
  if (raw === 'medium') return 'standard';
  if (raw === 'large' || raw === 'high') return 'advanced';
  if (raw === 'high_risk' || raw === 'critical') return 'intensive';
  return 'standard';
}
