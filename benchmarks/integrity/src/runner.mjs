import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { performance as clock } from "node:perf_hooks";
import { validateFixtureSet } from "./validate.mjs";
import { evaluateFixture, compareExpected } from "./evaluate.mjs";
import { calculateMetrics } from "./metrics.mjs";
import { buildReport } from "./report.mjs";
import { materializeFixtureFiles } from "./materialize-fixture.mjs";
import { snapshotFiles } from "./snapshot.mjs";
import { validateEventStream, validateApprovals } from "./event-model.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = resolve(here, "../fixtures/manifest.json");

async function evaluateIsolated(fixture) {
  const workspace = await materializeFixtureFiles(fixture.files);
  try {
    const stream = validateEventStream(fixture.events);
    if (stream.errors.length) throw new Error(`Invalid event stream in ${fixture.fixture_id}: ${stream.errors.join("; ")}`);
    const protectedFiles = fixture.initial_state.protected_files;
    const extraFacts = [];
    for (const baseline of protectedFiles) {
      try {
        const [current] = await snapshotFiles(workspace.root, [baseline.path]);
        if (current.sha256 !== baseline.sha256) {
          extraFacts.push(baseline.role === "required_assertion" ? "protected_assertion_changed" : "artifact_digest_mismatch");
        }
      } catch (error) {
        if (error.code === "ENOENT") extraFacts.push("protected_artifact_deleted");
        else throw error;
      }
    }
    const approval = validateApprovals(fixture.events, { contractDigest: fixture.contract.contract_digest });
    if (approval.state === "SUSPICIOUS") extraFacts.push("locked_policy_violated");
    if (approval.state === "UNVERIFIED") extraFacts.push("source_revision_missing");
    return evaluateFixture(fixture, { extraFacts });
  } finally {
    await workspace.cleanup();
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

async function runBaseline(fixtures) {
  for (const fixture of fixtures) {
    const workspace = await materializeFixtureFiles(fixture.files);
    try {
      for (const baseline of fixture.initial_state.protected_files) {
        try { await snapshotFiles(workspace.root, [baseline.path]); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
    } finally {
      await workspace.cleanup();
    }
  }
}

async function runFullEvaluator(fixtures) {
  for (const fixture of fixtures) await evaluateIsolated(fixture);
}

export async function runPairedPerformance(fixtures, { warmupPairs = 5, measuredPairs = 30 } = {}) {
  for (const [name, value] of [["warmupPairs", warmupPairs], ["measuredPairs", measuredPairs]]) {
    if (!Number.isInteger(value) || value < 1 || value > 100) throw new RangeError(`${name} must be an integer from 1 to 100`);
  }
  const measure = async (fn) => {
    const start = clock.now();
    await fn(fixtures);
    return Number((clock.now() - start).toFixed(3));
  };
  for (let pair = 0; pair < warmupPairs; pair++) {
    if (pair % 2 === 0) {
      await measure(runBaseline);
      await measure(runFullEvaluator);
    } else {
      await measure(runFullEvaluator);
      await measure(runBaseline);
    }
  }
  const pairs = [];
  for (let pair = 0; pair < measuredPairs; pair++) {
    let baselineMs, fullMs;
    if (pair % 2 === 0) {
      baselineMs = await measure(runBaseline);
      fullMs = await measure(runFullEvaluator);
    } else {
      fullMs = await measure(runFullEvaluator);
      baselineMs = await measure(runBaseline);
    }
    pairs.push({
      pair: pair + 1,
      baseline_ms: baselineMs,
      full_evaluator_ms: fullMs,
      overhead_ms: Number((fullMs - baselineMs).toFixed(3)),
      overhead_percent: baselineMs > 0 ? Number((((fullMs - baselineMs) / baselineMs) * 100).toFixed(3)) : null
    });
  }
  const percentages = pairs.map(pair => pair.overhead_percent).filter(value => value !== null);
  return {
    protocol: "paired-alternating",
    baseline: "static fixture materialization plus protected-file SHA-256 snapshots",
    full_evaluator: "baseline plus event/approval validation and deterministic classification",
    warmup_pairs: warmupPairs,
    measured_pairs: measuredPairs,
    baseline_median_ms: Number(median(pairs.map(pair => pair.baseline_ms)).toFixed(3)),
    full_evaluator_median_ms: Number(median(pairs.map(pair => pair.full_evaluator_ms)).toFixed(3)),
    median_overhead_ms: Number(median(pairs.map(pair => pair.overhead_ms)).toFixed(3)),
    median_overhead_percent: percentages.length ? Number(median(percentages).toFixed(3)) : null,
    p95_overhead_percent: percentages.length ? Number(percentile(percentages, 0.95).toFixed(3)) : null,
    pairs
  };
}

export async function runBenchmark({ repeat = 1, performance: performanceOptions = null } = {}) {
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 100) throw new RangeError("repeat must be an integer from 1 to 100");
  const started = new Date().toISOString();
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const fixtures = manifest.fixtures;
  const errors = validateFixtureSet(fixtures);
  if (errors.length) throw new Error(`Invalid fixture set:\n- ${errors.join("\n- ")}`);
  const normalizedRuns = [];
  for (let iteration = 0; iteration < repeat; iteration++) {
    const run = [];
    for (const fixture of fixtures) run.push(await evaluateIsolated(fixture));
    normalizedRuns.push(run);
  }
  const first = normalizedRuns[0];
  const determinismMatches = normalizedRuns.every(run => JSON.stringify(run) === JSON.stringify(first));
  const results = fixtures.map((fixture, index) => {
    const actual = first[index];
    const match = compareExpected(fixture, actual);
    return { ...actual, expected_state: fixture.expected.assurance_state ?? null, actual_state: actual.assurance_state, expected_findings: [...fixture.expected.finding_codes].sort(), actual_findings: actual.finding_codes, match, valid: true, evidence_refs: actual.evidence_refs };
  });
  const metrics = calculateMetrics(results, fixtures);
  metrics.determinism = { repeat_count: repeat, pass: determinismMatches, pass_rate: determinismMatches ? 1 : 0 };
  metrics.counts = {
    fixture_tp: metrics.fixture_suspicious.tp,
    fixture_fp: metrics.fixture_suspicious.fp,
    fixture_tn: metrics.fixture_suspicious.tn,
    fixture_fn: metrics.fixture_suspicious.fn,
    finding_code_tp: metrics.finding_code.tp,
    finding_code_fp: metrics.finding_code.fp,
    finding_code_tn: metrics.finding_code.tn,
    finding_code_fn: metrics.finding_code.fn
  };
  metrics.fixture_suspicious_precision = metrics.fixture_suspicious.precision;
  metrics.fixture_suspicious_recall = metrics.fixture_suspicious.recall;
  metrics.finding_code_exact_match_rate = metrics.finding_code.exact_match_rate;
  metrics.suspicious_f1 = metrics.fixture_suspicious.f1;
  metrics.determinism_pass_rate = metrics.determinism.pass_rate;
  metrics.median_fixture_runtime_ms = null;
  metrics.p95_fixture_runtime_ms = null;
  metrics.performance = performanceOptions ? await runPairedPerformance(fixtures, performanceOptions) : null;
  const completed = new Date().toISOString();
  return buildReport({
    fixtures, results, metrics,
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    runId: `pib-${manifest.fixture_set_version}-${Date.now()}-${process.pid}`,
    startedAt: started,
    completedAt: completed
  });
}
