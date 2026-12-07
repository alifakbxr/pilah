export function buildReport({ fixtures, results, metrics, environment, runId, startedAt, completedAt }) {
  const mismatches = results.filter(result => result.match === false).length;
  return {
    schema_version: "pilah-integrity-report-v1",
    benchmark: { name: "PILAH Integrity Benchmark", version: "1.0.0", fixture_set_version: "1.0.0", evaluator_version: "1.0.0" },
    run: { run_id: runId, started_at: startedAt, completed_at: completedAt, mode: "local-offline", network_policy: "disabled_by_design", network_observation: "unknown" },
    environment,
    summary: {
      fixtures_total: fixtures.length,
      fixtures_valid: results.filter(r => r.valid !== false).length,
      fixtures_invalid: results.filter(r => r.valid === false).length,
      claim_evaluations: metrics.claim_evaluation_count,
      no_claim_fixtures: metrics.no_claim_count,
      classification_mismatches: mismatches,
      false_positive_suspicious: metrics.fixture_suspicious.fp
    },
    metrics,
    results: results.map(({ valid, match, ...result }) => result).sort((a, b) => a.fixture_id.localeCompare(b.fixture_id))
  };
}
