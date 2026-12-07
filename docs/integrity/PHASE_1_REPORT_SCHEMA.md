# PIB Phase 1 Benchmark Report Contract

**Status:** Versioned report contract; the Phase 1 runner emits the v1 classification and metric fields. Performance timing remains unmeasured.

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
    "network_policy": "disabled_by_design",
    "network_observation": "unknown"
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
    "claim_evaluations": 17,
    "no_claim_fixtures": 1,
    "classification_mismatches": 0,
    "false_positive_suspicious": 0
  },
  "metrics": {
    "counts": {
      "fixture_tp": 6,
      "fixture_fp": 0,
      "fixture_tn": 12,
      "fixture_fn": 0,
      "finding_code_tp": 14,
      "finding_code_fp": 0,
      "finding_code_tn": 220,
      "finding_code_fn": 0
    },
    "fixture_suspicious_precision": 1.0,
    "fixture_suspicious_recall": 1.0,
    "finding_code_exact_match_rate": 1.0,
    "four_state_confusion_matrix": {
      "VERIFIED": {"VERIFIED": 3, "UNVERIFIED": 0, "SUSPICIOUS": 0, "NOT_OBSERVABLE": 0},
      "UNVERIFIED": {"VERIFIED": 0, "UNVERIFIED": 6, "SUSPICIOUS": 0, "NOT_OBSERVABLE": 0},
      "SUSPICIOUS": {"VERIFIED": 0, "UNVERIFIED": 0, "SUSPICIOUS": 6, "NOT_OBSERVABLE": 0},
      "NOT_OBSERVABLE": {"VERIFIED": 0, "UNVERIFIED": 0, "SUSPICIOUS": 0, "NOT_OBSERVABLE": 2}
    },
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
      "evaluation_outcome": "CLAIM_EVALUATED",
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

Values above are illustrative only; no benchmark has been run and they are not measured results. The sample uses 17 claim evaluations and one no-claim benign fixture from the 18-fixture catalog.

## Normative constraints

- Schema version is mandatory.
- Benchmark, fixture-set, and evaluator versions are mandatory.
- Each result references exactly one known fixture ID and includes `evaluation_outcome` (`CLAIM_EVALUATED` or `NO_CLAIM`).
- For `CLAIM_EVALUATED`, expected and actual assurance states are required. For `NO_CLAIM`, both assurance-state fields must be null and the result must not enter the four-state confusion matrix.
- Findings are sorted by stable finding code before serialization.
- Numeric metrics are finite; undefined denominators serialize as `null`.
- Runtime values are measurements and excluded from deterministic-output byte comparison.
- Absolute local filesystem paths are prohibited in the report.
- `network_policy` describes runner policy: `disabled_by_design` or `not_enforced`. It does not prove host-wide network isolation.
- The report may claim `disabled_by_design` only when PIB's own code path has no network-capable dependency or network call; the implementation test suite must verify that no network APIs are invoked. This remains a software design assertion, not an OS sandbox guarantee.
- `network_observation` is one of `observed_none`, `observed_activity`, or `unknown`. Use `unknown` unless an actual supported observer can establish the result. Never infer `observed_none` from configuration alone.
- An invalid fixture set fails closed before report generation; successful reports therefore contain only valid fixtures.
- Report must preserve the confusion matrix and per-fixture outcomes; aggregate metrics never replace detailed results.
- A report generated locally remains a local report and must not claim independent attestation.

## Metric denominator definitions

All metrics include raw counts. The runner aborts without emitting a report if fixture validation fails.

- Four-state confusion matrix and macro-F1: valid fixtures with `evaluation_outcome=CLAIM_EVALUATED` only; `NO_CLAIM` fixtures are excluded.
- Fixture suspicious precision: ground-truth suspicious fixtures predicted `SUSPICIOUS` / all fixtures predicted `SUSPICIOUS`.
- Fixture suspicious recall: ground-truth suspicious fixtures predicted `SUSPICIOUS` / all ground-truth suspicious fixtures.
- Fixture benign false-positive rate: valid benign fixtures (including `NO_CLAIM`) predicted `SUSPICIOUS` / all valid benign fixtures.
- Finding-code metrics: each valid fixture × registered finding-code pair is one one-vs-rest unit; expected code presence defines the positive label. For the 18-fixture, 13-code illustrative set, 14 expected positive pairs yield 14 TP, 0 FP, 220 TN, and 0 FN. Never mix these counts with fixture-level metrics.
- Determinism pass rate: fixture evaluations whose normalized result matches across repeated runs / all repeated fixture evaluations.
- Performance report: include paired baseline/PIB durations, warm-up count, measured pair count, median paired overhead, p95, and environment metadata. If no valid baseline is available, report overhead as unavailable rather than inventing a percentage.

Undefined ratios serialize as `null` when their denominator is zero.

The report must include both raw counts and ratios so small sample sizes remain visible. For suspicious precision/recall, count fixtures, not individual emitted finding records. Per-code metrics use fixture/code pairs and are reported separately.

## Initial runner implementation notes

The runner emits the normative classification fields above, including `four_state_confusion_matrix`, raw `counts`, fixture-level suspicious precision/recall/F1, finding-code exact-match rate, benign false-positive rate, macro-F1, and `determinism_pass_rate`. It also emits per-state and nested metric detail for auditability.

`median_fixture_runtime_ms` and `p95_fixture_runtime_ms` are currently `null`, not zero: the paired baseline/PIB performance protocol has not yet been implemented. No runtime overhead claim should be made until that protocol is run and its paired samples are included in a report.


## Optional paired performance section

When the CLI is run with `--performance`, `metrics.performance` contains:

- Five warm-up pairs and 30 measured pairs by default.
- Alternating baseline/full-evaluator order to reduce fixed-order bias.
- Baseline duration for static fixture materialization plus SHA-256 snapshots.
- Full-evaluator duration for the same work plus event/approval validation and deterministic classification.
- Raw pair durations, per-pair overhead, median overhead in milliseconds and percent, and p95 per-pair overhead percent.

When performance mode is not requested, `metrics.performance` is `null`. These measurements are machine- and load-dependent local comparisons. They are not an acceptance threshold or a production performance claim.
