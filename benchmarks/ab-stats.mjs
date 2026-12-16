/**
 * Zero-dependency paired statistical analysis & economic proxy calculator
 * for PILAH A/B benchmark experiments.
 */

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

/**
 * Deterministic paired bootstrap confidence interval for continuous metric deltas (candidate - baseline).
 * Refuses to report statistical significance when n < 5.
 */
export function pairedBootstrapCI(deltas, { seed = 20261216, iterations = 2000, alpha = 0.05 } = {}) {
  const valid = (Array.isArray(deltas) ? deltas : []).filter(v => typeof v === 'number' && Number.isFinite(v));
  const n = valid.length;
  if (n === 0) {
    return { n: 0, mean: null, median: null, ci_low: null, ci_high: null, insufficient_sample: true, seed };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const mean = valid.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? sorted[(n - 1) >> 1] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  if (n < 5) {
    return {
      n,
      mean: Number(mean.toFixed(3)),
      median: Number(median.toFixed(3)),
      ci_low: null,
      ci_high: null,
      insufficient_sample: true,
      note: 'Sample size < 5; confidence interval omitted to avoid misleading significance claims.',
      seed,
    };
  }
  const rng = mulberry32(seed);
  const boots = [];
  for (let i = 0; i < iterations; i++) {
    let sum = 0;
    for (let j = 0; j < n; j++) sum += valid[Math.floor(rng() * n)];
    boots.push(sum / n);
  }
  boots.sort((a, b) => a - b);
  const loIdx = Math.max(0, Math.floor((alpha / 2) * iterations));
  const hiIdx = Math.min(iterations - 1, Math.floor((1 - alpha / 2) * iterations));
  return {
    n,
    mean: Number(mean.toFixed(3)),
    median: Number(median.toFixed(3)),
    ci_low: Number(boots[loIdx].toFixed(3)),
    ci_high: Number(boots[hiIdx].toFixed(3)),
    alpha,
    iterations,
    insufficient_sample: false,
    seed,
  };
}

function logFactorial(n) {
  let s = 0;
  for (let i = 2; i <= n; i++) s += Math.log(i);
  return s;
}

function binomProb(k, n, p = 0.5) {
  return Math.exp(logFactorial(n) - logFactorial(k) - logFactorial(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

/**
 * Exact two-sided McNemar test for paired binary outcomes [{ baseline: bool, candidate: bool }].
 * Refuses to claim significance when discordant pairs (b + c) < 5.
 */
export function mcnemarPairedTest(pairs) {
  let bothPass = 0, bothFail = 0, baselineOnly = 0, candidateOnly = 0;
  for (const p of Array.isArray(pairs) ? pairs : []) {
    if (typeof p?.baseline !== 'boolean' || typeof p?.candidate !== 'boolean') continue;
    if (p.baseline && p.candidate) bothPass++;
    else if (!p.baseline && !p.candidate) bothFail++;
    else if (p.baseline && !p.candidate) baselineOnly++;
    else candidateOnly++;
  }
  const n = bothPass + bothFail + baselineOnly + candidateOnly;
  const discordant = baselineOnly + candidateOnly;
  const effectDiff = n ? Number(((candidateOnly - baselineOnly) / n).toFixed(4)) : null;
  if (discordant < 5) {
    return {
      n,
      both_pass: bothPass,
      both_fail: bothFail,
      baseline_only: baselineOnly,
      candidate_only: candidateOnly,
      discordant,
      effect_rate_diff: effectDiff,
      p_value: null,
      insufficient_sample: true,
      note: 'Fewer than 5 discordant pairs; p-value omitted.',
    };
  }
  const kMin = Math.min(baselineOnly, candidateOnly);
  let tail = 0;
  for (let k = 0; k <= kMin; k++) tail += binomProb(k, discordant, 0.5);
  const pValue = Math.min(1, 2 * tail);
  return {
    n,
    both_pass: bothPass,
    both_fail: bothFail,
    baseline_only: baselineOnly,
    candidate_only: candidateOnly,
    discordant,
    effect_rate_diff: effectDiff,
    p_value: Number(pValue.toFixed(6)),
    insufficient_sample: false,
  };
}

/**
 * Primary economic metric: Cost per Verified Successful Task (proxies reported separately; never invents billing savings).
 */
export function computeCostPerVerifiedTask(attempts) {
  const valid = (Array.isArray(attempts) ? attempts : []).filter(a => a && a.infra_success === true);
  const verified = valid.filter(a => a.task_accepted === true);
  const totalWallMs = valid.reduce((s, a) => s + (typeof a.wall_ms === 'number' ? a.wall_ms : 0), 0);
  const tokenRows = valid.filter(a => typeof a.official_total_tokens === 'number' && Number.isFinite(a.official_total_tokens));
  const totalTokens = tokenRows.length === valid.length && valid.length > 0
    ? tokenRows.reduce((s, a) => s + a.official_total_tokens, 0)
    : null;

  return {
    infra_valid_attempts: valid.length,
    verified_successful_tasks: verified.length,
    wall_ms_per_verified_task: verified.length > 0 ? Number((totalWallMs / verified.length).toFixed(1)) : null,
    official_tokens_per_verified_task: (verified.length > 0 && totalTokens !== null)
      ? Math.round(totalTokens / verified.length)
      : null,
    monetary_cost_usd: null,
    note: 'Runtime and official provider tokens are reported as separate proxies; monetary billing cost is never invented.',
  };
}
