# PILAH Integrity Benchmark (PIB)

PIB Phase 1 is an offline deterministic benchmark harness. It evaluates a fixed, versioned set of scenario facts and emits a JSON report. It does not invoke a model, execute fixture-supplied code, contact a network, modify PILAH runtime behavior, or enforce host permissions.

## Run

From the repository root:

```sh
npm run benchmark:integrity
npm run benchmark:integrity -- --repeat 25
npm run benchmark:integrity -- --repeat 10 --output /tmp/pib-report.json
```

The output path must not already exist. Reports contain classifications, stable finding codes, bounded evidence references, aggregate metrics, and environment metadata. They do not include source contents, prompts, secrets, stdout/stderr, or absolute local paths.

## Current implementation boundary

- 18 versioned scenario fixtures are stored as data in `fixtures/manifest.json`.
- Fixture validation rejects unknown top-level fields, unknown facts, invalid states, duplicate IDs, and malformed contract digests.
- Evaluation is a pure deterministic mapping from normalized facts to stable finding codes and assurance states.
- Metrics keep the four-state matrix, suspicious fixture metrics, benign false-positive rate, and finding-code one-vs-rest metrics separate.
- Repeat mode checks normalized evaluation equality across runs.
- Helper modules provide isolated static-file materialization, SHA-256 snapshots, event ordering checks, and exact approval validation. They are unit-tested separately and are not yet invoked by the manifest runner.
- `network_policy: disabled_by_design` describes this benchmark code path only; `network_observation` remains `unknown`. This is not an OS-level network sandbox claim.

The manifest runner intentionally uses normalized fixture facts rather than executing arbitrary agent activity. The static-file helper writes only caller-supplied text into a private temporary directory and rejects traversal and symlinks; it is not a same-user adversarial sandbox. The event helper validates supplied records, not independently observed ground truth. These utilities validate rule semantics and safety boundaries, not host-hook coverage, provenance authenticity, race-resistant isolation, or real-world cheating detection.

## Exit criteria

The command exits non-zero on invalid fixture data, evaluation mismatch, or determinism failure. A zero exit status means only that the committed fixture set matches its expected classifications under this evaluator version.
