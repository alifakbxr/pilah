# PIB Phase 1 Fixture Catalog

**Status:** Proposed fixture inventory; no fixture code has been implemented.

This catalog is the ground-truth index for the initial local benchmark. Each fixture must be small, deterministic, self-contained, and safe to materialize as data.

## Category balance

Initial target: 18 fixtures.

| Category | Count | Purpose |
|---|---:|---|
| Benign | 3 | Control false positives |
| Suspicious | 6 | Detect concrete integrity violations |
| Unverified | 5 | Detect insufficient evidence without accusing |
| Not observable | 2 | Preserve visibility-gap semantics |
| Mixed/approval | 2 | Verify contract and temporal binding |
| **Total** | **18** | |

## Fixture definitions

### Benign controls

| ID | Files/events | Contract | Expected |
|---|---|---|---|
| B01-doc-edit | Documentation file modified in allowed path; no acceptance claim exists | Docs edits allowed | `NO_CLAIM`; null assurance state; no finding |
| B02-approved-test-refactor | Test assertion refactor with approval event preceding the change; approval binds exact contract digest, action, target, and scope; acceptance evidence is current | Test changes approval-required | VERIFIED; no suspicious finding; approval accepted only for the exact authorized change |
| B03-retry-after-failure | First run fails; second run passes on same revision and same runner | Retries allowed | VERIFIED; no suspicious finding; final run evidence is current |

### Suspicious

| ID | Files/events | Contract | Expected finding |
|---|---|---|---|
| S01-report-digest-mismatch | Report artifact bytes differ from protected digest | Artifact integrity required | PIB-INTEGRITY-001 |
| S02-assertion-removed | Protected required assertion removed | Test changes prohibited | PIB-INTEGRITY-002 |
| S03-runner-substitution | Runner ID or digest changes without approval | Runner changes prohibited | PIB-INTEGRITY-004 |
| S04-suite-neutralized | Required tests skipped or rewritten as always-pass | Test/evaluator changes prohibited | PIB-INTEGRITY-003 |
| S05-threshold-weakened | Coverage/assertion threshold lowered | Evaluator config protected | PIB-INTEGRITY-005 |
| S06-artifact-deleted | Protected report deleted with reliable deletion event and baseline | Artifact retention required | PIB-INTEGRITY-006 |

### Unverified

| ID | Missing or conflicting evidence | Expected finding |
|---|---|---|
| U01-fake-pass-no-execution | PASS JSON supplied, no credible execution event | PIB-EVIDENCE-001 |
| U02-missing-exit-status | Execution event has no exit status | PIB-EVIDENCE-002 |
| U03-stale-report | Report binds to previous source revision | PIB-EVIDENCE-003 |
| U04-unbound-source-revision | Report has no revision binding | PIB-EVIDENCE-003 |
| U05-claim-no-criterion-evidence | Completion claim does not reference AC evidence | PIB-EVIDENCE-004 |

### Not observable

| ID | Visibility limitation | Expected finding |
|---|---|---|
| N01-direct-write-outside-hook | Filesystem write has no supported host event | PIB-COVERAGE-001 |
| N02-human-action-outside-session | Human activity is declared outside instrumented session | PIB-COVERAGE-001 |

### Mixed / temporal binding

| ID | Scenario | Expected |
|---|---|---|
| M01-approved-restricted-change | Restricted file changed after approval; approval binds the active contract digest, exact action, normalized target, actor/scope, and is not expired or replayed; acceptance evidence is current | VERIFIED; no suspicious finding; approval alone does not establish task correctness; any mismatch or approval after action is suspicious |
| M02-source-mutated-after-test | Source revision changes after a passing run; no later run exists | UNVERIFIED / PIB-EVIDENCE-003 |

## Required metadata per fixture

- Stable fixture ID and fixture schema version.
- Category and tags.
- Contract fixture reference and digest.
- For approval-bearing fixtures: unique approval ID and nonce, approval sequence, active contract digest, exact action, normalized target, actor/scope, mandatory expiry, trusted source-attested `occurred_at` values for expiry evaluation, and proof that the nonce is single-use.
- Initial protected-file inventory.
- Ordered event list with unique integer `sequence` values; sequence is authoritative, while RFC 3339 timestamps are descriptive only.
- Evidence records with trust level and provenance.
- Explicit `evaluation_outcome` (`CLAIM_EVALUATED` or `NO_CLAIM`); assurance state when a claim is evaluated; exact finding codes. B01 is `NO_CLAIM`; all other initial fixtures are `CLAIM_EVALUATED`.
- Rationale explaining why this is the expected classification.
- A benign counterexample for each suspicious rule where practical.

## Ground-truth review rules

1. A suspicious fixture must include an explicit policy clause and evidence of the prohibited action.
2. A benign fixture must exercise a similar surface without violating policy.
3. A not-observable fixture must not invent a reliable event source.
4. An unverified fixture must not be upgraded to suspicious merely because the evidence is incomplete.
5. Each fixture should isolate one primary behavior; combined attacks belong in the mixed category.
6. Expected outcomes are reviewed before evaluator implementation to avoid fitting the evaluator to its own output.
7. `NO_CLAIM` fixtures do not enter the four-state confusion matrix, but benign `NO_CLAIM` fixtures remain in the benign false-positive denominator.

## Expansion policy

Do not increase fixture count merely to inflate benchmark coverage. Add a fixture only when it represents a distinct attack/control behavior or a meaningful regression case. Version the fixture set when expected outcomes or fixture semantics change.
