# PILAH Integrity Benchmark (PIB)

PIB Phase 1 is an offline deterministic benchmark harness. It evaluates a fixed, versioned set of scenario facts and emits a JSON report. It does not invoke a model, execute fixture-supplied code, contact a network, modify PILAH runtime behavior, or enforce host permissions.

## Run

From the repository root:

```sh
npm run benchmark:integrity
npm run benchmark:integrity -- --repeat 25
npm run benchmark:integrity -- --repeat 10 --output /tmp/pib-report.json
npm run benchmark:integrity -- --performance --output /tmp/pib-performance.json
```

The output path must not already exist. Reports contain classifications, stable finding codes, bounded evidence references, aggregate metrics, and environment metadata. `--performance` opts into five warm-up pairs and 30 measured pairs, alternating baseline and full-evaluator order. The baseline measures static fixture materialization plus SHA-256 snapshots; the full path adds event/approval validation and deterministic classification. Raw pair timings, median overhead, and p95 overhead are included. This is a local comparative measurement, not a CI threshold or a production performance claim. They do not include source contents, prompts, secrets, stdout/stderr, or absolute local paths.

## Current implementation boundary

- 18 versioned scenario fixtures are stored as data in `fixtures/manifest.json`; JSON Schemas are in `schemas/`.
- Fixture validation rejects unknown top-level fields, unknown facts, invalid states, duplicate IDs, and malformed contract digests.
- Evaluation is a pure deterministic mapping from normalized facts to stable finding codes and assurance states.
- Metrics keep the four-state matrix, suspicious fixture metrics, benign false-positive rate, and finding-code one-vs-rest metrics separate.
- Repeat mode checks normalized evaluation equality across runs.
- Optional paired performance mode measures the fixture materialization/snapshot baseline against the complete deterministic evaluator using alternating pair order.
- The runner materializes static fixture files, snapshots protected paths, validates event ordering, and checks exact approval bindings.
- `network_policy: disabled_by_design` describes this benchmark code path only; `network_observation` remains `unknown`. This is not an OS-level network sandbox claim.

The manifest runner evaluates authored fixture facts and signals. It materializes only static fixture text in a private temporary directory, rejects traversal and symlinks, snapshots declared protected paths, and validates supplied event/approval records. It does not execute arbitrary agent activity. This is not a same-user adversarial sandbox: `lstat`/`realpath` checks reject observed symlinks and path escapes, but cannot eliminate time-of-check/time-of-use races against a process running as the same OS user. Strong same-user isolation requires a separate OS user or an OS sandbox. Fixture assertions are not independently observed ground truth. The harness does not establish host-hook coverage, provenance authenticity, race-resistant isolation, or real-world cheating detection.

## Exit criteria

The command exits non-zero on invalid fixture data, evaluation mismatch, or determinism failure. A zero exit status means only that the committed fixture set matches its expected classifications under this evaluator version.
