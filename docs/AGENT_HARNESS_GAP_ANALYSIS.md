# Agent Harness Upgrade — Architecture Gap Analysis

**Status:** P0/P1 implementation merged; D6 live Antigravity host acceptance remains pending  
**Target:** PILAH 1.3.x, P0–P1  
**Implementation baseline:** `main` at `8edd19dce389b24c135d7e950ad20f733b513e05`  
**Audit date:** 7 December 2026

## 1. Executive assessment

PILAH already contains most primitives needed for a native-first Maker–Checker workflow: instruction inspection, task identity, versioned checkpoints, explicit conversation linkage, acceptance plans, verification runs, evidence artifacts, hook metadata, and bounded recovery signals.

The main gap is not the absence of four agent personas. It is the absence of a durable, revision-bound relationship between:

1. a task and its frozen acceptance criteria;
2. the Maker's checkpoint and source revision;
3. a review packet and the reviewer's structured verdict;
4. verification runs and their criterion-level evidence; and
5. the final human acceptance decision.

P0 should therefore clarify context and role contracts without creating an orchestrator. P1 should add the smallest additive data and MCP contract needed to bind review results to existing task and verification records.

**Non-goal:** this work does not create a multi-agent runtime, enforce host permissions, make an AI reviewer an independent authority, or turn local test reports into proof of production correctness.

## 2. Audited source baseline

The audit used the repository's current `main` ref and these source-of-truth files:

| Area | Audited files | Relevant existing capability |
|---|---|---|
| Public MCP contract | `src/tools.mjs`, `docs/CONTRACTS.md`, `schemas/mcp-tools.json` | Four public tools; bounded operations; schema budget |
| Instruction quality | `src/instruction-drift.mjs`, `tests/instruction_drift.test.mjs` | Known instruction-file discovery, duplicate/conflict heuristics, quality scoring, revision fingerprint, read-only proposals |
| Task lifecycle | `src/task-continuity.mjs`, `schemas/database.sql` | Workspace-scoped tasks, optimistic checkpoints, explicit conversation links |
| Verification | `src/verification.mjs`, `src/engine.mjs` | Review context, acceptance plans, named local report parsing, evidence persistence, stale checks |
| Native workflow | `skills/pilah/SKILL.md`, `rules/AGENTS.md`, `docs/ARCHITECTURE.md` | Native-first abstention, read-first support, no automatic agents |
| Hooks | `hooks.json`, `src/hook-ledger.mjs`, `docs/TASK_CONTINUITY_PHASE_3.md` | Bounded lifecycle and selected PostToolUse metadata |
| Integrity model | `docs/integrity/ASSURANCE_STATES.md`, `docs/integrity/PHASE_1_IMPLEMENTATION.md` | VERIFIED / UNVERIFIED / SUSPICIOUS / NOT_OBSERVABLE; deterministic fixture benchmark |

Package baseline: `@aliip/pilah@1.3.0`, Node `>=22.13.0`.

## 3. Existing capabilities — do not rebuild

### 3.1 Instruction inspection

`inspectInstructionDrift(root)` already discovers a bounded set of known instruction locations, rejects unsafe files, redacts likely secrets from directive output, computes per-file SHA-256 fingerprints, detects exact duplicate directives and narrow polarity conflicts, scores quality heuristically, and emits approval-gated proposals.

Current bounds include 32 candidate files, 64 KiB per file, 512 KiB total, and 400 analyzed directives. It is read-only.

`collectInstructionLearnings(store, workspaceId, revision)` already emits approval-gated candidates from decisions in the latest completed, revision-matched task checkpoint. It is intentionally narrow: it does not aggregate historical failures or establish that a decision is a reusable lesson.

### 3.2 Task continuity

Existing operations include `task_start`, `task_checkpoint`, `task_status`, `task_handoff`, `task_context_capture`, `task_context_restore`, and `task_loop_check`.

The task model already has:
- opaque workspace-scoped task IDs;
- operational status and phase;
- optimistic versioned checkpoints;
- explicit conversation linkage;
- owner / worker / reviewer role values in the database;
- bounded task and checkpoint retention;
- bounded notes screened for common credential patterns.

Important limits:
- `task_handoff` currently links the receiving conversation as a worker through the public contract;
- task status and checkpoint responses explicitly report `verified:false`;
- task completion is operational state, not acceptance;
- a source revision is a reference, not proof of workspace-wide freshness;
- task continuity does not control or launch Antigravity workers.

### 3.3 Verification and evidence

The existing verification model is already more nuanced than a binary test result:

- `plan` creates acceptance criteria; persistence is explicit via `persist_plan:true`;
- `review` creates a bounded, read-only review context packet and is not a correctness verdict;
- `assess` parses named JUnit, TAP, or PILAH JSON test assertions and persists evidence;
- `verify_handoff` checks local evidence freshness and provenance constraints;
- specialized assessment operations cover release, semantic, and browser evidence.

Evidence records include workspace, revision, criterion, status, evidence type, artifact path, artifact SHA-256, metadata, and timestamp. Runs store a revision, verdict, criteria JSON, and timestamp.

The current design deliberately does not treat ordinary local reports as independent proof of browser, security, hardware, semantic, or release claims.

## 4. Confirmed architecture gaps

| ID | Gap | Evidence in current source | Consequence | Proposed response |
|---|---|---|---|---|
| G1 | No formal task-to-plan-to-run link | `tasks`, `acceptance_plans`, `runs`, and `evidence` are separate records; plan/run rows do not carry task identity | A later reviewer or Coach cannot reliably reconstruct which run assessed which task checkpoint | Add a narrow task-verification link in P1; do not duplicate evidence |
| G2 | No persisted structured Checker result | `review` returns context with `not_assessed`; `assess` covers machine report assertions | Review verdict, findings, manual claims, and surgical scope are not a durable task artifact | Add append-only task review record, clearly labelled reviewer-reported |
| G3 | Public handoff does not expose reviewer role | DB permits `reviewer`; current contract describes handoff as worker | Reviewer linkage is not represented by the public workflow | Add optional explicit `role: worker|reviewer` to handoff; role is metadata, not authorization |
| G4 | Progress Log semantics do not match the proposed four fields | Existing checkpoint fields are completed, pending, decisions, next action; legacy recovery checkpoint has completed, next steps, decisions, pending tests | Mapping pending tests to all broken work or decisions to future memory would silently change meaning | Add a canonical optional four-field progress log while preserving legacy fields |
| G5 | Context budget is not tier-aware | Instruction audit measures bytes, line-derived quality signals, directives, duplicates, and conflicts; no Always-On/task/reference classification | A single 40-line cap can penalize reference material and miss always-loaded cost | Add tier-aware reporting; keep 40 lines as a warning heuristic, not truncation |
| G6 | No formal audit result contract | Existing review packet and machine assessment are separate | Consumers can confuse reviewer opinion with machine-verified evidence | Add `audit` as a structured, revision-bound reviewer report operation |
| G7 | Existing learning is not failure-pattern aggregation | `collectInstructionLearnings` reads latest completed task decisions only | It cannot distinguish recurring agent failures from environment noise | Defer to P2; P1 must first establish durable task/review/evidence linkage |
| G8 | Host event coverage is incomplete by design | Hooks observe a supported subset of lifecycle and tool events | A hook cannot be assumed to see every MCP response or all model decisions | Keep hook-triggered learning out of P0–P1; test host support before P3 |

## 5. Important distinctions

### 5.1 Four independent state dimensions

Do not overload one `status` field.

- **Work status:** current operational task state (`in_progress`, `blocked`, `completed`, `cancelled`).
- **Review status:** reviewer report (`not_requested`, `pending`, `pass`, `fail`, `inconclusive`, `stale`).
- **Verification status:** derived from the existing named evidence and run semantics (`not_tested`, `passed`, `failed`, `blocked`, `inconclusive`, `stale`).
- **Human acceptance:** a human decision. P0–P1 may report `ready_for_human_acceptance`; they must not infer `accepted` from Maker or Checker output.

Review PASS is not the Integrity Benchmark assurance state VERIFIED. An AI-generated audit report is a reviewer assertion with provenance metadata, not an independent attestation.

### 5.2 Reviewer separation is workflow separation, not a security boundary

A separate conversation and explicit `reviewer` role reduce self-review and make the workflow auditable. They do not cryptographically prove a different human, model, or process. Conversation IDs are caller-supplied metadata. The host remains responsible for identity and permissions.

### 5.3 Surgical scope is advisory in P0–P1

PILAH is read-first and does not mediate every native file write. A `surgical_scope` can constrain the requested fix and support diff review, but it cannot guarantee that an agent edits only those paths. Do not describe it as a sandbox or write authorization boundary.

## 6. Priority and dependency assessment

### P0 — Context and role contract

1. Define Always-On, task-specific, and reference tiers.
2. Extend instruction audit reporting with line count, bytes, approximate token cost, tier, and warning reasons.
3. Keep the 40-line rule as a handbook warning; never truncate or rewrite automatically.
4. Document Maker, Checker, and Surgical Fix duties in the Skill.
5. Require evidence-backed findings; do not require a fixed number of defects.
6. Keep trivial tasks at zero PILAH calls and retain native-first abstention.

P0 should not add a new runtime, new database tables, or automatic workers.

### P1 — Evidence-backed audit and handoff

1. Add canonical four-part progress log with a strict eight-line rendered limit.
2. Preserve all existing checkpoint fields and behavior for old callers.
3. Expose explicit reviewer linkage through the existing task handoff operation.
4. Add a structured `pilah_verify(operation="audit")` contract.
5. Bind review output to task ID, task version, checkpoint sequence, persisted acceptance plan, and current source revision.
6. Link task, acceptance plan, run, and evidence records without copying evidence payloads.
7. Treat missing criteria, stale revision, invalid evidence references, and partial review as INCONCLUSIVE or STALE, never PASS.
8. Keep reviewer claims separate from machine verification and human acceptance.

### Deferred P2/P3

- P2 Coach must consume verified/reviewed historical records only after P1 establishes provenance and task links.
- P3 hooks may mark audit failures as candidates only after a supported host event is demonstrated. Hooks must not diagnose or create rules.
- A/B workflow benchmarks belong after the audit contract and fixture corpus are stable.

## 7. Design constraints and non-goals

- Exactly four public MCP tools remain: `pilah_context`, `pilah_impact`, `pilah_verify`, `pilah_evidence`.
- Preserve lazy tool discovery and native-first zero-call behavior.
- Keep all operations workspace-authorized and bounded.
- Do not persist transcripts, chain-of-thought, raw prompts, or raw tool arguments.
- Do not add automatic source writes, permission changes, agent launch, or compaction.
- Do not claim that an audit PASS means PIB VERIFIED.
- Do not claim same-user SQLite tamper resistance.
- Do not use LLM output as the sole basis for a security or release assurance claim.
- Keep the full generated MCP schema within the existing 6,500-byte contract budget; measure it in CI.
- Schema and database changes must be additive and preserve existing local databases.

## 8. Open design gates before implementation

| Gate | Required decision / evidence |
|---|---|
| D1 | Confirm the canonical progress-log field contract and legacy fallback semantics |
| D2 | Confirm whether persisted acceptance plans are mandatory for audit (recommended: yes) |
| D3 | Confirm exact task-review and task-verification link schema |
| D4 | Measure projected full and minimal MCP schema size before accepting new fields |
| D5 | Confirm how current revision is obtained without implying a full workspace rescan |
| D6 | Confirm reviewer linkage UX and host behavior in a live Antigravity session |
| D7 | Define which criterion types may use reviewer-only evidence and which require machine evidence |
| D8 | Confirm additive SQLite migration and rollback behavior against an existing v2 database |

## 9. Source references

- [MCP contracts](CONTRACTS.md)
- [Architecture](ARCHITECTURE.md)
- [Task Continuity Phase 1](TASK_CONTINUITY_PHASE_1.md)
- [Task Continuity Phase 2](TASK_CONTINUITY_PHASE_2.md)
- [Task Continuity Phase 3](TASK_CONTINUITY_PHASE_3.md)
- [Integrity assurance states](integrity/ASSURANCE_STATES.md)
- [Integrity Benchmark Phase 1](integrity/PHASE_1_IMPLEMENTATION.md)
- [Host validation runbook](HOST_VALIDATION.md)
- [Instruction drift implementation](../src/instruction-drift.mjs)
- [Task continuity implementation](../src/task-continuity.mjs)
- [Verification implementation](../src/verification.mjs)


## 10. Design gate disposition

D1, D2, D3, D5, D7, and D8 now have explicit source-backed decisions. D4 has been measured and is a hard blocker for public schema expansion: the standard four-tool `tools/list` payload is 6,487 bytes against a 6,500-byte ceiling, leaving only 13 bytes. Reduce it to 6,200 bytes or less before adding P1 input fields. D6 remains pending live Antigravity host acceptance and cannot be closed by CI.

P0 and P1 are implemented and merged in [PRs #180–#184](https://github.com/alifakbxr/pilah/pulls?q=is%3Apr+is%3Amerged+180%2C181%2C182%2C183%2C184). The standard public MCP schema is 5,890 bytes (310 bytes below the 6,200-byte gate); the P1 audit migration, task-plan ownership relation, evidence binding, and regression coverage are in `main`. D6 remains pending live Antigravity host acceptance and cannot be closed by CI. See [Agent Harness Design Gate Decisions](AGENT_HARNESS_DESIGN_DECISIONS.md) and [Host Validation](HOST_VALIDATION.md).
