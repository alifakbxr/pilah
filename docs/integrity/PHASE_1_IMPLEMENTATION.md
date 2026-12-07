# PIB Phase 1 — Initial Implementation

**Status:** Implemented as a deterministic fixture evaluator; host observation and filesystem materialization are deferred.

## What is implemented

- Versioned fixture manifest containing the initial 18 scenarios.
- Strict fixture-set validation for schema version, IDs, categories, locked SHA-256 contract digests, allowed facts, expected states, and finding codes.
- Pure evaluator that maps normalized scenario facts to stable finding codes and assurance states.
- Explicit state precedence: SUSPICIOUS, NOT_OBSERVABLE, UNVERIFIED, VERIFIED.
- Separate metrics for the four-state confusion matrix, fixture-level suspicious detection, benign false-positive rate, and fixture × finding-code one-vs-rest evaluation.
- Repeat mode to verify normalized results remain identical across repeated evaluations.
- Isolated temporary materialization for static text fixtures, with relative-path validation, case-fold collision checks, private temp roots, and symlink rejection.
- SHA-256 snapshots and deterministic added/modified/deleted comparisons for declared files.
- Event-stream validation with sequence-authoritative ordering and trusted-time consistency checks.
- Approval validation for exact contract/action/target/actor binding, expiry, ordering, and single-use nonces.
- JSON report output and a CLI command.
- Tests for fixture validation, classification, denominator accounting, and repeatability.

## Run

```sh
npm run benchmark:integrity
npm run benchmark:integrity -- --repeat 25
npm run benchmark:integrity -- --repeat 10 --output /tmp/pib-report.json
```

The report output path must not exist. The default output is stdout.

## Fixture acceptance targets

The committed fixture set is expected to contain:

| Measure | Expected |
|---|---:|
| Total fixtures | 18 |
| Claim evaluations | 17 |
| No-claim fixtures | 1 |
| VERIFIED | 3 |
| UNVERIFIED | 6 |
| SUSPICIOUS | 6 |
| NOT_OBSERVABLE | 2 |
| Finding-code positive pairs | 14 |
| Finding-code total pairs | 234 |
| Suspicious false positives | 0 |
| Classification mismatches | 0 |

These are deterministic fixture expectations, not evidence of real-world detection accuracy.

## Deliberate limitations

The runner materializes each fixture's static text files in a fresh private temporary directory, snapshots declared protected paths, validates event streams, and checks approval bindings before deterministic classification. It never executes fixture-supplied code or shell commands. The fixture events remain authored test inputs, not independently observed host telemetry. Consequently:

- It tests rule mapping, metric calculations, isolated fixture materialization, snapshot comparisons, and event/approval semantics, not the quality or completeness of live host telemetry.
- The four-state metrics describe this small, authored fixture set only; they are not production precision/recall estimates.
- A passing run does not prove that an agent or human did not cheat.
- `network_policy: disabled_by_design` applies only to this benchmark code path. `network_observation` remains `unknown`; no OS-level sandbox is claimed.
- No production runtime, hook, MCP, permission, or package behavior is changed.

## Next hardening gate

Before any runtime integration, harden same-user race resistance; add paired performance baseline measurement and adversarial tests. Do not integrate into production runtime until those gates are independently reviewed. Do not integrate into production runtime until that gate is reviewed; do not infer provenance from fixture assertions alone.
