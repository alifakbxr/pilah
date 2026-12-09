import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCacheAndEfficiency, normalizeEfficiencyProfile } from '../src/efficiency-engine.mjs';
import { selectAdaptiveStrategy } from '../src/adaptive-strategy.mjs';
import { evaluateSkillRubric, assessSkillCatalogQuality } from '../src/skill-eval.mjs';

test('efficiency engine: attributes cache hit rates and warm-cache handoff policy', () => {
  const result = analyzeCacheAndEfficiency({
    inputTokens: 2000,
    cacheReadTokens: 8000,
    outputTokens: 500,
    lastTurnInputTokens: 500,
    lastTurnCacheReadTokens: 4500,
    idleSeconds: 12,
    repeatedReads: 0,
    mcpCalls: 0,
    workerCount: 0,
    skillsLoaded: 2,
    verificationPassed: true,
  });

  assert.equal(result.derived.cumulative_cache_hit_rate, 0.8);
  assert.equal(result.derived.latest_turn_cache_hit_rate, 0.9);
  assert.equal(result.derived.warm_cache_active, true);
  assert.equal(result.derived.handoff_policy, 'preserve_warm_cache');
  assert.equal(result.loop.diagnose, 'healthy');
  assert.equal(result.loop.verify, 'verified');
  assert.ok(result.plain_language_summary.some(s => s.includes('direct execution')));
  assert.ok(result.plain_language_summary.some(s => s.includes('2 relevant skills were loaded')));
});

test('efficiency engine: flags cache TTL idle risk and repeated file reads', () => {
  const result = analyzeCacheAndEfficiency({
    inputTokens: 5000,
    cacheReadTokens: 5000,
    idleSeconds: 90, // > 55s idle
    repeatedReads: 4,
    mcpCalls: 2,
    workerCount: 1,
  });

  assert.equal(result.derived.cache_ttl_risk, true);
  assert.equal(result.derived.repeated_reads, 4);
  assert.ok(result.diagnoses.some(d => d.code === 'cache_ttl_idle_warning'));
  assert.ok(result.diagnoses.some(d => d.code === 'repeated_file_reads'));
  assert.ok(result.recommendations.some(r => r.code === 'use_context_slice_or_skeleton'));
  assert.ok(result.plain_language_summary.some(s => s.includes('4 repeated file reads')));
});

test('adaptive strategy: exposes 4 canonical efficiency profiles and worker guardrails', () => {
  assert.equal(normalizeEfficiencyProfile('small'), 'minimal');
  assert.equal(normalizeEfficiencyProfile('medium'), 'standard');
  assert.equal(normalizeEfficiencyProfile('large'), 'advanced');
  assert.equal(normalizeEfficiencyProfile('high_risk'), 'intensive');

  // Small task: single agent preferred, multi-agent blocked
  const small = selectAdaptiveStrategy({ task: 'fix typo in header', repoFiles: 5, affectedFiles: 1, scopeKnown: true });
  assert.equal(small.profile, 'minimal');
  assert.equal(small.worker_overhead_guard.allow_multi_agent, false);

  // Large task: multi-agent permitted only with independent partitioning
  const large = selectAdaptiveStrategy({ task: 'cross-file architecture refactor', repoFiles: 600, affectedFiles: 12 });
  assert.equal(large.profile, 'advanced');
  assert.equal(large.worker_overhead_guard.allow_multi_agent, true);
});

test('skill evaluation: evaluates deterministic quality and trigger rubrics', () => {
  const goodSkill = {
    name: 'test-runner',
    description: 'Use when running targeted unit tests and checking exit codes.',
    scope: 'workspace',
    symlinked: false,
  };
  const evGood = evaluateSkillRubric(goodSkill);
  assert.ok(evGood.score >= 85);
  assert.equal(evGood.grade, 'A');
  assert.equal(evGood.findings.length, 0);

  const badSkill = {
    name: 'Bad Name!',
    description: 'short',
  };
  const evBad = evaluateSkillRubric(badSkill);
  assert.ok(evBad.score < 60);
  assert.equal(evBad.grade, 'Needs Review');
  assert.ok(evBad.findings.some(f => f.code === 'invalid_skill_name'));
  assert.ok(evBad.findings.some(f => f.code === 'vague_description'));

  const catalog = assessSkillCatalogQuality([goodSkill, badSkill]);
  assert.equal(catalog.total_evaluated, 2);
  assert.equal(catalog.passing_count, 1);
});
