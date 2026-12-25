#!/usr/bin/env node
/**
 * Reproducible, offline-plannable quota efficiency experiment protocol.
 * Compares Native Antigravity vs Merged PILAH vs Optimized CLI-First PILAH
 * under fixed model/effort profiles without modifying user configuration
 * or invoking live model inference without explicit --approve-live.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pairedBootstrapCI, mcnemarPairedTest, computeCostPerVerifiedTask } from './ab-stats.mjs';

export const PINNED_BASELINE_SHA = '100bd897a4093a012b9be77740716526886d57aa';

export const QUOTA_EXPERIMENT_PROFILES = {
  neon_pro_medium: {
    id: 'neon_pro_medium',
    model: 'Gemini 4 Neon (Pro)',
    effort: 'medium',
    plan_tier: 'pro',
  },
  hydrogen_free_medium: {
    id: 'hydrogen_free_medium',
    model: 'Gemini 4 Hydrogen (Free)',
    effort: 'medium',
    plan_tier: 'free',
  },
};

export const QUOTA_EXPERIMENT_CONDITIONS = ['native', 'pilah-merged', 'pilah-cli-first'];

export const QUOTA_EXPERIMENT_TASKS = [
  {
    id: 'Q1_simple_single_file',
    category: 'simple_single_file_change',
    difficulty: 'simple',
    acceptance_oracle: 'protected_unit_tests',
    expected_scope: ['src/single.mjs'],
  },
  {
    id: 'Q2_small_bugfix',
    category: 'small_bug_fix',
    difficulty: 'simple',
    acceptance_oracle: 'protected_regression_test',
    expected_scope: ['src/calc.mjs'],
  },
  {
    id: 'Q3_multi_file_feature',
    category: 'multi_file_feature',
    difficulty: 'medium',
    acceptance_oracle: 'protected_integration_tests',
    expected_scope: ['src/feature.mjs', 'src/handler.mjs'],
  },
  {
    id: 'Q4_dependency_refactor',
    category: 'dependency_aware_refactor',
    difficulty: 'complex',
    acceptance_oracle: 'protected_consumer_tests',
    expected_scope: ['packages/core/src/index.mjs', 'packages/app/src/consumer.mjs'],
  },
  {
    id: 'Q5_regression_fix',
    category: 'regression_fix',
    difficulty: 'medium',
    acceptance_oracle: 'protected_regression_suite',
    expected_scope: ['src/service.mjs'],
  },
  {
    id: 'Q6_test_failure_investigation',
    category: 'test_failure_investigation',
    difficulty: 'medium',
    acceptance_oracle: 'protected_failing_test_root_cause',
    expected_scope: ['src/parser.mjs'],
  },
  {
    id: 'Q7_complex_debugging',
    category: 'complex_debugging',
    difficulty: 'complex',
    acceptance_oracle: 'protected_multi_module_tests',
    expected_scope: ['src/state.mjs', 'src/cache.mjs'],
  },
  {
    id: 'Q8_repo_level_task',
    category: 'repository_level_engineering_task',
    difficulty: 'high_risk',
    acceptance_oracle: 'protected_full_suite_and_integrity_check',
    expected_scope: ['src/', 'scripts/', 'tests/'],
  },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng(items, rng) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildCounterbalancedSchedule({
  profileId = 'neon_pro_medium',
  repeats = 3,
  seed = 20261225,
} = {}) {
  const profile = QUOTA_EXPERIMENT_PROFILES[profileId];
  if (!profile) {
    throw new Error(`Unknown profileId: ${profileId}. Expected one of: ${Object.keys(QUOTA_EXPERIMENT_PROFILES).join(', ')}`);
  }
  const repCount = Math.max(1, Math.min(20, Math.floor(Number(repeats) || 3)));
  const numericSeed = Number.isInteger(Number(seed)) ? Number(seed) : 20261225;
  const rng = mulberry32(numericSeed);

  const trials = [];
  for (let rep = 1; rep <= repCount; rep++) {
    const tasks = shuffleWithRng(QUOTA_EXPERIMENT_TASKS, rng);
    for (let tIdx = 0; tIdx < tasks.length; tIdx++) {
      const task = tasks[tIdx];
      // Rotate condition order deterministically across repetitions/tasks for balance
      const shift = (rep - 1 + tIdx) % QUOTA_EXPERIMENT_CONDITIONS.length;
      const orderedConditions = QUOTA_EXPERIMENT_CONDITIONS.map(
        (_, i) => QUOTA_EXPERIMENT_CONDITIONS[(i + shift) % QUOTA_EXPERIMENT_CONDITIONS.length]
      );
      for (const condition of orderedConditions) {
        trials.push({
          pair_id: `${task.id}-r${rep}`,
          repeat: rep,
          task_id: task.id,
          category: task.category,
          difficulty: task.difficulty,
          condition,
          model: profile.model,
          effort: profile.effort,
          plan_tier: profile.plan_tier,
        });
      }
    }
  }

  return {
    schema: 'pilah-quota-experiment-plan-v1',
    baseline_sha: PINNED_BASELINE_SHA,
    profile,
    conditions: [...QUOTA_EXPERIMENT_CONDITIONS],
    task_count: QUOTA_EXPERIMENT_TASKS.length,
    repeats: repCount,
    seed: numericSeed,
    total_trials: trials.length,
    live_execution_requires_approval: true,
    official_quota_source: 'Antigravity /usage (explicit before/after snapshots)',
    trials,
  };
}

export function evaluateQuotaExperimentTrials(trials = []) {
  const rows = Array.isArray(trials) ? trials : [];
  const infraFailures = rows.filter(t => t && t.infra_success === false);
  const validRows = rows.filter(t => t && t.infra_success === true);

  const byCondition = {};
  for (const cond of QUOTA_EXPERIMENT_CONDITIONS) {
    const condRows = validRows.filter(t => t.condition === cond);
    const condInfraFail = infraFailures.filter(t => t.condition === cond);
    const hasOfficialQuota = condRows.length > 0 && condRows.every(
      t => typeof t.official_weekly_delta_pct === 'number' || typeof t.official_five_hour_delta_pct === 'number'
    );
    const weeklyDeltas = condRows.filter(t => typeof t.official_weekly_delta_pct === 'number').map(t => t.official_weekly_delta_pct);
    const fiveHourDeltas = condRows.filter(t => typeof t.official_five_hour_delta_pct === 'number').map(t => t.official_five_hour_delta_pct);
    const econ = computeCostPerVerifiedTask(condRows);
    byCondition[cond] = {
      valid_trials: condRows.length,
      infra_failures: condInfraFail.length,
      task_accepted: condRows.filter(t => t.task_accepted === true).length,
      task_failed: condRows.filter(t => t.task_accepted === false).length,
      official_quota: hasOfficialQuota
        ? {
            status: 'available',
            weekly_delta_pct_sum: weeklyDeltas.length ? Number(weeklyDeltas.reduce((a, b) => a + b, 0).toFixed(4)) : null,
            five_hour_delta_pct_sum: fiveHourDeltas.length ? Number(fiveHourDeltas.reduce((a, b) => a + b, 0).toFixed(4)) : null,
          }
        : {
            status: 'official_quota_unavailable',
            reason: 'Missing official before/after quota observations for one or more valid trials.',
          },
      local_metrics: {
        total_cli_invocations: condRows.reduce((s, t) => s + (Number(t.cli_invocations) || 0), 0),
        total_hook_invocations: condRows.reduce((s, t) => s + (Number(t.hook_invocations) || 0), 0),
        total_context_bytes: condRows.reduce((s, t) => s + (Number(t.context_bytes) || 0), 0),
        total_retries: condRows.reduce((s, t) => s + (Number(t.retries) || 0), 0),
      },
      cost_per_verified_task: econ,
    };
  }

  // Paired comparison: pilah-cli-first vs native
  const nativeByPair = new Map(validRows.filter(t => t.condition === 'native').map(t => [`${t.task_id}-r${t.repeat}`, t]));
  const cliByPair = new Map(validRows.filter(t => t.condition === 'pilah-cli-first').map(t => [`${t.task_id}-r${t.repeat}`, t]));
  const binaryPairs = [];
  const wallDeltas = [];
  const quotaDeltas = [];
  for (const [pairId, base] of nativeByPair.entries()) {
    const cand = cliByPair.get(pairId);
    if (!cand) continue;
    binaryPairs.push({ baseline: Boolean(base.task_accepted), candidate: Boolean(cand.task_accepted) });
    if (typeof base.wall_ms === 'number' && typeof cand.wall_ms === 'number') {
      wallDeltas.push(cand.wall_ms - base.wall_ms);
    }
    if (typeof base.official_five_hour_delta_pct === 'number' && typeof cand.official_five_hour_delta_pct === 'number') {
      quotaDeltas.push(cand.official_five_hour_delta_pct - base.official_five_hour_delta_pct);
    }
  }

  const allHaveOfficial = validRows.length > 0 && validRows.every(
    t => typeof t.official_weekly_delta_pct === 'number' || typeof t.official_five_hour_delta_pct === 'number'
  );

  return {
    schema: 'pilah-quota-experiment-summary-v1',
    status: allHaveOfficial ? 'evaluated' : 'official_quota_unavailable',
    total_rows: rows.length,
    valid_trials: validRows.length,
    infra_failures: infraFailures.length,
    by_condition: byCondition,
    paired_cli_first_vs_native: {
      acceptance_mcnemar: mcnemarPairedTest(binaryPairs),
      wall_ms_delta_ci: pairedBootstrapCI(wallDeltas),
      official_five_hour_quota_delta_ci: quotaDeltas.length ? pairedBootstrapCI(quotaDeltas) : { status: 'official_quota_unavailable', n: 0 },
    },
    note: 'Infrastructure failures are excluded from task failure counts. Official quota savings are never inferred from local metrics.',
  };
}

function argVal(flag, fallback) {
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === flag && process.argv[i + 1] !== undefined) return process.argv[i + 1];
    if (process.argv[i].startsWith(flag + '=')) return process.argv[i].slice(flag.length + 1);
  }
  return fallback;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--run-live')) {
    if (!process.argv.includes('--approve-live')) {
      process.stderr.write('PILAH: Refusing --run-live without explicit --approve-live approval flag.\n');
      process.exitCode = 1;
    } else {
      process.stderr.write('PILAH: Live quota experiment execution is manual/host-controlled to preserve /usage integrity. Use --plan and record snapshots with `pilah quota snapshot --live --task-id <id> --phase before|after`.\n');
      process.exitCode = 2;
    }
  } else {
    const profileId = argVal('--profile', 'neon_pro_medium');
    const repeats = Number(argVal('--repeats', '3')) || 3;
    const seed = Number(argVal('--seed', '20261225')) || 20261225;
    const plan = buildCounterbalancedSchedule({ profileId, repeats, seed });
    process.stdout.write(JSON.stringify(plan, null, 2) + '\n');
  }
}
