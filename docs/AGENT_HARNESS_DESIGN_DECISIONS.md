# Agent Harness P0/P1 — Design Gate Decisions

**Status:** D1–D8 decisions recorded; P0/P1 implementation merged; D6 live host acceptance pending.  
**Baseline:** PILAH 1.3.0, `main` at `8edd19dce389b24c135d7e950ad20f733b513e05`.  
**Scope:** Resolve the D1–D8 gates listed in the Gap Analysis and P0/P1 Technical Design.

## Executive decision

Six gates are closed by source-backed decisions (D1, D2, D3, D5, D7, D8). D4 is satisfied by the compact public schema and remains a hard budget for every addition. D6 remains an external host-acceptance gate because GitHub CI cannot prove Antigravity conversation identity or live handoff behavior.

| Gate | Decision | Status |
|---|---|---|
| D1 — Progress-log contract | Four required single-line strings when supplied; legacy callers remain unchanged and are not auto-mapped | Closed |
| D2 — Persisted plan | Mandatory and explicitly linked to the same task; unbound/cross-task plans cannot PASS | Closed |
| D3 — Review/evidence persistence | Keep append-only `task_reviews` plus normalized `task_verification_links`; reuse evidence records | Closed |
| D4 — MCP schema budget | Keep the 6,500-byte hard ceiling; target <=6,200 bytes with >=300 bytes headroom | Satisfied: P1 public schema 5,890 bytes, 310 bytes headroom |
| D5 — Revision binding | Bind to latest indexed revision; freshness preflight required; audit must not claim it rescanned the entire workspace | Closed with explicit limitation |
| D6 — Reviewer handoff UX | Validate with two real Antigravity conversations and actual host handoff | Pending live host test |
| D7 — Evidence policy | Reviewer prose alone can never satisfy a criterion or produce PASS | Closed |
| D8 — SQLite migration | Schema v3, additive nullable column + new tables, transactional reconciliation, no lossy backfill | Implemented in PR #183; P1 audit adds an idempotent task↔plan relation; existing v3 stores reconcile it additively |

## D1 — Canonical progress log

Keep the exact four keys already specified in the P0/P1 Technical Design:

- `done_so_far`
- `still_broken`
- `next_step`
- `remember_next_time`

When supplied, all four must be present and non-empty, each a single-line string of at most 240 characters. Reject CR, LF, NUL, and detected credential patterns. Do not silently truncate. The rendered handoff remains at most eight lines.

Legacy fields retain their existing meanings. In particular, `pending_tests` is not equivalent to `still_broken`, and `decisions` is not equivalent to `remember_next_time`. Old callers that omit the new object continue to work; return `progress_log: null` and `progress_log_source: "legacy_fields_only"`. Do not backfill old rows.

## D2 — Persisted acceptance plan is mandatory

An audit that can return PASS must reference an existing persisted acceptance plan created through the existing `pilah_verify(operation="plan", persist_plan=true)` path.

The audit must validate that:
1. The plan belongs to the authorized workspace and task.
2. The plan is bound to the same source revision as the checkpoint under review.
3. The submitted criterion ID set exactly matches the frozen plan.
4. No caller-supplied aggregate verdict is trusted.

Missing plan is a validation error, not a reviewer-only audit mode. A non-passing diagnostic review can still use the existing `review` operation, which remains read-only context generation and does not persist a verdict.

## D3 — Persistence and relationships

Retain the two-table design because review reports and machine-run linkage have different cardinality and lifecycle.

### `task_reviews`

Append-only application record:

- `id` primary key
- `workspace_id`, `task_id`
- `task_version`, `checkpoint_sequence`
- `plan_id`, `source_revision`, `review_context_sha`
- nullable `reviewer_conversation_id`
- `verdict` constrained to `pass|fail|inconclusive|stale`
- `criteria_json`, `findings_json`, `manual_checks_json`, `surgical_scope_json`
- `created_at`

Bind task, checkpoint, plan and reviewer conversation with foreign keys where the existing key shape permits. Validate workspace equality in application code. Do not expose update/delete operations for review records in P1.

### `task_verification_links`

One row per task/checkpoint/run relationship:

- `workspace_id`, `task_id`, `checkpoint_sequence`
- `plan_id`, `run_id`, `source_revision`, `created_at`
- unique key on `(task_id, checkpoint_sequence, run_id)`

Validate workspace and revision equality in application code. Reuse existing `runs.criteria_json` and evidence IDs; never copy evidence payloads into task tables. This keeps machine evidence canonical and avoids divergent duplicate records.

## D4 — MCP schema budget is a hard blocker, not an estimate

Measured from the current branch's `schemas/mcp-tools.json`:

| Measurement | Serialized bytes |
|---|---:|
| Original standard four-tool profile before compaction | 6,487 |
| Existing contract ceiling | 6,500 |
| Remaining standard-profile headroom | 13 |
| Minimal-profile equivalent after the existing host sanitizer | 5,151 |
| Standard schema after progress log and reviewer role (PR #183) | 5,900 |
| Standard schema with structured audit (PR #184) | 5,890 |
| Headroom below the 6,200-byte P1 gate after audit | 309 |

The pretty-printed fixture file is 14,904 bytes; that is not the measured `tools/list` payload and must not be used as the budget number.

**Decision:** Do not add P1 input fields to the public MCP schema until the compact standard profile is merged and remains at **6,200 bytes or less**, leaving at least 300 bytes of headroom. PR #182 was merged. The P1 progress-log and reviewer-role fields now measure **5,900 bytes** (300 bytes of headroom) before audit input. P1 audit keeps the standard profile at **5,890 bytes** (310 bytes of headroom). The regression gate remains <=5,900 bytes so at least 300 bytes remain under the 6,200-byte target. The public `pilah_verify` and `pilah_evidence` projections omit repetitive string `maxLength` and nested field-description hints, while the standard `pilah_context` and `pilah_impact` schemas retain constraints so the minimal profile remains smaller. The Checker audit is advertised as a compact object envelope. Private server schemas retain every original bound and enforce the complete nested audit contract. The minimal profile does not waive the standard-profile ceiling. Any schema compaction must preserve that validation behavior and be covered by generated-schema and standard/minimal parity tests.

Every P1 implementation PR must include a generated `tools/list` byte-budget test. It must fail above 5,900 bytes, preserving at least 300 bytes of headroom under the 6,200-byte target. No raising the 6,500-byte ceiling to make the feature fit.

## D5 — Revision source and freshness semantics

The authoritative stored revision is the workspace's latest indexed revision, resolved through the existing `Store.latest(workspaceId)` / `workspaces.current_revision_id` path. Bind the audit to that revision and require the persisted plan and checkpoint to carry the same revision.

Before asking a Checker to audit, the workflow must run the existing context freshness operation and capture the returned revision. The audit then recomputes and validates the bounded review-context fingerprint for that same indexed revision. If the plan, checkpoint, current indexed revision, or review-context fingerprint differs, return STALE.

**Explicit limitation:** This is a revision-bound audit of the latest indexed snapshot, not proof that every byte in the working tree was rescanned at the instant the audit was submitted. The audit operation must not trigger an unbounded full-workspace scan. Do not label the result “live filesystem clean”; expose the revision and freshness timestamp. For high-assurance flows, run freshness again after the audit and invalidate the review if the revision changed.

## D6 — Live Antigravity reviewer handoff remains open

No source-only or GitHub Actions test can prove that Antigravity actually starts a separate reviewer conversation, propagates the intended conversation ID, or exposes the expected handoff role.

Before P1 is considered host-accepted, run the documented host validation with:
1. One owner/Maker conversation that creates a task and checkpoint.
2. A separate Checker conversation linked through explicit reviewer handoff.
3. A confirmation that the reviewer can read the bounded review packet and submit the audit.
4. A negative case showing that a missing or mismatched reviewer link cannot be described as an independent reviewer.
5. A second run in a fresh workspace to rule out accidental state reuse.

Record host version, plugin version, conversation linkage outcome, and sanitized acceptance result only. Do not store transcript content or claim cryptographic reviewer independence. Until this test passes, label host behavior `not_tested`.

## D7 — Criterion evidence policy

Reviewer prose is never sufficient evidence for PASS, regardless of criterion type. Audit references must resolve to existing evidence in the same workspace and the named criterion.

- `build`, `unit`, `integration`: require matching machine evidence from the existing `assess` path. The evidence metadata must carry the same `plan_id`; its persisted run must contain the exact frozen criterion IDs and named result; the evidence record, run and intact report artifact must match the current revision. Checker notes cannot replace this chain.
- `browser`, `visual`, `hardware`, `security`, `independent`: require the appropriate independent/type-specific evidence. Local named tests and reviewer assertions cannot independently attest these types, consistent with `localEvidencePolicy()`.
- Manual checks are recorded as explicit human/reviewer claims with provenance and timestamp. They may supplement a report but cannot satisfy a criterion's evidence requirement or turn INCONCLUSIVE into PASS.

The plan descriptions must exactly match the ordered acceptance criteria frozen in the task's initial checkpoint. The audit request pins task version, checkpoint sequence, source revision and review-context SHA. A missing/mismatched active reviewer link forces INCONCLUSIVE; a linked reviewer remains unauthenticated trace metadata. A criterion with no valid evidence is INCONCLUSIVE unless a concrete, located finding establishes FAIL. The aggregate audit can PASS only when every frozen criterion has sufficient, valid evidence and all revision/workspace bindings match.

## D8 — SQLite migration and rollback

The inspected storage layer already reconciles the canonical DDL against existing databases inside `BEGIN IMMEDIATE`, adds missing non-key columns, creates missing tables/indexes, validates the resulting columns, updates both schema markers, and rolls back the transaction on error. It rejects databases whose schema marker is newer than the runtime.

Use **schema version 3** for P1:

1. Add nullable `task_checkpoints.progress_log_json`; do not backfill legacy rows.
2. Add `task_reviews` and `task_verification_links` through canonical DDL.
3. Preserve all existing tasks, agents, checkpoints, plans, runs, and evidence.
4. Keep migration additive and idempotent. Do not add a new non-null/key column to an existing table through the generic column reconciliation path.
5. On any DDL or validation failure, transaction rollback must leave the v2 database intact.
6. A v2 database must open and migrate to v3; a second open must be a no-op; a v3 database opened by a v2 runtime must fail safely as “newer schema” rather than downgrade.

Required fixtures: a populated v2 database, a v2 database with no task rows, a partially upgraded/corrupt schema, and a v3 reopen. Compare row counts and stable IDs before/after migration. “Rollback” means transactional rollback on failed upgrade; no automatic downgrade migration is planned.

## Implementation order after these decisions

1. P0 instruction-tier reporting and Maker/Checker guidance, without MCP schema expansion.
2. Schema-budget compaction as a separate, tested change before P1 public input additions.
3. P1 additive v3 migration and migration fixtures.
4. P1 checkpoint and handoff contract additions.
5. P1 audit validator and persisted report, with deterministic verdict derivation.
6. Standard/minimal schema parity, 6,200-byte budget, MCP stdio, cross-platform and security tests.
7. Live Antigravity D6 acceptance before declaring P1 host-ready.

**Implementation status:** P0/P1 runtime changes are merged through PRs #180–#184. This decision record documents the governing contracts; D6 remains an external Antigravity host-acceptance gate.
