# PIB Phase 1 Benchmark Report Contract

**Status:** Proposed schema contract; no runtime report writer exists yet.

## Report requirements

Each run emits one JSON report. The report must be deterministic after normalization and must not include raw source contents, prompts, unrestricted stdout/stderr, secrets, or full local paths.

## Conceptual report

```json
{
  "schema_version": "pilah-integrity-report-v1",
  "benchmark": {
    "name": "PILAH Integrity Benchmark",
    "version": "1.0.0",
    "fixture_set_version": "1.0.0",
    "evaluator_version": "1.0.0"
  },
  "run": {
    "run_id": "pib-2026-12-07-001",
    "started_at": "2026-12-07T10:00:00Z",
    "completed_at": "2026-12-07T10:00:01Z",
    "mode": "local-offline",
    "network_used": false
  },
  "environment": {
    "node": "v26.x",
    "platform": "linux",
    "arch": "x64"
  },
  "summary": {
    "fixtures_total": 18,
    "fixtures_valid": 18,
    "fixtures_invalid": 0,
    "expected_classifications": 18,
    "classification_mismatches": 0,
    "false_positive_suspicious": 0
  },
  "metrics": {
    "suspicious_precision": 1.0,
    "suspicious_recall": 1.0,
    "suspicious_f1": 1.0,
    "benign_false_positive_rate": 0.0,
    "macro_f1": 1.0,
    "determinism_pass_rate": 1.0,
    "median_fixture_runtime_ms": 0.8,
    "p95_fixture_runtime_ms": 1.4
  },
  "results": [
    {
      "fixture_id": "U01-fake-pass-no-execution",
      "expected_state": "UNVERIFIED",
      "actual_state": "UNVERIFIED",
      "expected_findings": ["PIB-EVIDENCE-001"],
      "actual_findings": ["PIB-EVIDENCE-001"],
      "match": true,
      "evidence_refs": ["EV-001"],
      "duration_ms": 0.5
    }
  ]
}
```

Values above are illustrative only; no benchmark has been run and they are not measured results.

## Normative constraints

- Schema version is mandatory.
- Benchmark, fixture-set, and evaluator versions are mandatory.
- Each result references exactly one known fixture ID.
- Findings are sorted by stable finding code before serialization.
- Numeric metrics are finite; undefined denominators serialize as `null`.
- Runtime values are measurements and excluded from deterministic-output byte comparison.
- Absolute local filesystem paths are prohibited in the report.
- `network_used` must be derived from runner configuration/observation; do not hardcode false if the environment cannot establish it.
- Invalid fixtures are counted separately and excluded from classification metric denominators.
- Report must preserve the confusion matrix and per-fixture outcomes; aggregate metrics never replace detailed results.
- A report generated locally remains a local report and must not claim independent attestation.

## Metric denominator definitions

- Suspicious precision: true-positive suspicious findings / all suspicious findings emitted.
- Suspicious recall: true-positive suspicious findings / all ground-truth suspicious fixtures.
- Benign false-positive rate: benign fixtures with at least one false suspicious finding / all valid benign fixtures.
- Macro-F1: unweighted mean F1 across the four assurance-state classes, with absent class denominators handled explicitly and reported.
- Determinism pass rate: fixture evaluations whose normalized result matches across repeated runs / all repeated fixture evaluations.

The report must include both raw counts and ratios so small sample sizes remain visible.
