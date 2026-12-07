# Agent Harness Upgrade — P0/P1 Technical Design

**Status:** P0 and P1 implementation merged; D6 live Antigravity host acceptance remains pending  
**Baseline:** `@aliip/pilah@1.3.0`, `main` at `8edd19dce389b24c135d7e950ad20f733b513e05`  
**Companion:** [Architecture Gap Analysis](AGENT_HARNESS_GAP_ANALYSIS.md)

## 1. Goals and non-goals

### Goals

- Keep PILAH native-first, read-first, lazy, and bounded.
- Define explicit Planner / Maker / Checker / Surgical Fix responsibilities without creating a custom agent runtime.
- Add tier-aware instruction budget reporting without truncating project files.
- Add a canonical four-part progress log while preserving existing checkpoint callers.
- Persist structured Checker reports bound to task, checkpoint, acceptance plan, and source revision.
- Reuse existing acceptance plans, runs, and evidence; add only narrow relationship records.
- Make stale or incomplete audits INCONCLUSIVE/STALE, never PASS.
- Keep human acceptance separate from Maker completion, Checker PASS, and local test success.

### Non-goals

- No new public MCP tool; keep exactly four tools.
- No autonomous worker launch, scheduling, permission changes, file-write enforcement, or forced compaction.
- No automatic handbook edits or rule application.
- No LLM judge in the Integrity Benchmark.
- No claim that separate conversation IDs prove independent identity.
- No claim that reviewer PASS is PIB VERIFIED or production assurance.
- No P0/P1 hooks that infer lessons from every failed command.

## 2. Design principles

1. **Native execution remains authoritative.** Antigravity owns reasoning, edits, commands, permissions, workers, and model selection.
2. **PILAH records workflow facts, not hidden reasoning.** Store task summaries, bounded progress, review outputs, references, and hashes; never transcripts or chain-of-thought.
3. **Evidence is not interpretation.** Existing evidence records remain the source for named machine assertions. A Checker report is a separate reviewer assertion.
4. **Revision binding is mandatory.** A report for revision A cannot pass revision B.
5. **No fabricated certainty.** Missing, stale, unbound, contradictory, or unsupported information is INCONCLUSIVE/STALE.
6. **Role labels are not authorization.** Explicit conversation linkage improves traceability but does not authenticate a human or model.
7. **Scope is advisory until host enforcement exists.** `surgical_scope` is a review contract, not a sandbox.
8. **Human approval remains explicit.** No Maker, Checker, or Coach can approve its own work or change rules.

## 3. P0 — Context budget and role contract

### 3.1 Instruction tiers

The audit should report three tiers. Tier assignment is deterministic and explainable; ambiguous files remain `unclassified`.

| Tier | Meaning | Loading expectation | Budget behavior |
|---|---|---|---|
| `always_on` | Small, high-priority instructions loaded by the host for most tasks | Host-controlled, not PILAH-injected | Strict budget warning; no automatic rewrite |
| `task_specific` | Scoped instructions relevant to the active task/path | Load only when task scope matches | Report estimated cost for selected files |
| `reference` | Handbook, architecture, runbooks, detailed standards | Read on demand | May exceed 40 lines; warn only when oversized for its role |
| `unclassified` | Location or host semantics are ambiguous | Do not assume always loaded | Report classification uncertainty |

Suggested deterministic signals:
- Root-level host instruction files such as `AGENTS.md`, `GEMINI.md`, or `CLAUDE.md` are candidates for always-on, but host loading semantics must not be inferred solely from filename.
- Nested instruction files under source directories are candidates for task-specific scope.
- `docs/**`, `handbook/**`, and explicit reference directories are candidates for reference.
- A user-provided manifest or future config may override classification, but must be explicit and revision-bound.

**40-line policy:** emit a warning for active handbook/instruction candidates above 40 physical lines. This is a heuristic threshold, not a universal maximum. Also report bytes and a documented approximate-token estimate. Never truncate, delete, or rewrite a file automatically.

The existing internal test budgets for `skills/pilah/SKILL.md`, `rules/AGENTS.md`, Always-On policy, and MCP schema remain separate guardrails. Do not replace them with a single 40-line rule.

### 3.2 Instruction audit response additions

Extend the existing `pilah_context(action="instructions")` report. Preserve current fields and add bounded metadata:

```json
{
  "instruction_revision": "sha256:...",
  "budget": {
    "line_warning_threshold": 40,
    "always_on": {"files": 1, "lines": 6, "bytes": 310, "estimated_tokens": 95},
    "task_specific": {"files": 2, "lines": 38, "bytes": 1700, "estimated_tokens": 470},
    "reference": {"files": 3, "lines": 240, "bytes": 9200, "estimated_tokens": 2500}
  },
  "files": [{
    "path": "AGENTS.md",
    "tier": "always_on",
    "lines": 6,
    "bytes": 310,
    "estimated_tokens": 95,
    "over_line_warning": false,
    "classification_basis": "root instruction candidate"
  }],
  "read_only": true
}
```

The token count is an estimate only; it is not the host's actual prompt token usage. Do not claim savings or actual loaded context unless the host provides independently observable data.

Implementation boundary:
- Extend `inspectInstructionDrift(root)` or a pure helper it calls.
- Keep existing file-count, byte, directive, secret-redaction, symlink, and path-safety limits.
- Keep heuristic quality/conflict findings explicitly labelled heuristic.
- Do not make `pilah doctor` recursively inspect arbitrary workspaces. The project-specific audit remains `pilah_context(action="instructions")`; `doctor` may report plugin-internal budget health only.
- Do not auto-fix. Proposed changes remain approval-gated.

### 3.3 Role contract

| Role | May do | Must not do |
|---|---|---|
| Planner | Define goal, scope, risks, acceptance criteria, native validation plan | Implement task or claim completion |
| Maker | Implement within task scope, run native checks, save checkpoints and evidence | Mark own output accepted or invent test results |
| Checker | Inspect current diff, task contract, criteria, and evidence in a fresh review context; emit PASS/FAIL/INCONCLUSIVE | Edit source, change acceptance criteria, or require a fixed number of findings |
| Surgical Fix | Correct valid FAIL findings within the proposed scope; rerun relevant checks | Expand scope silently or treat an advisory scope as enforced permission |
| Human owner | Accept/reject result and approve policy changes | Delegate final approval to Maker/Checker output |

Checker protocol:
1. Start from the frozen task criteria and current source revision.
2. Read the review packet and independently inspect relevant source/diff and evidence.
3. Check behavior/acceptance, security/data invariants, and regression/compatibility where applicable.
4. Each FAIL finding needs a concrete location and supporting reference or reproducible observation.
5. Zero findings is allowed. Do not invent defects to satisfy a quota.
6. If evidence is incomplete, contradictory, or inaccessible, return INCONCLUSIVE.
7. Do not edit files during review.
8. After a surgical fix, review the new revision; never reuse a previous revision's PASS.

The Skill should state that fresh conversation separation is a workflow recommendation, not cryptographic reviewer independence.

## 4. P1 — Canonical Progress Log

### 4.1 Canonical format

Use a compact object with exactly four single-line strings:

```json
{
  "done_so_far": "Implemented tenant-scoped query guard (EV-102).",
  "still_broken": "Regression test for cross-tenant access still fails (EV-108).",
  "next_step": "Fix the query boundary, then rerun the named regression test.",
  "remember_next_time": "Preserve tenant identity through repository boundaries."
}
```

Contract:
- All four keys are required when `progress_log` is supplied.
- Each value is a non-empty, single-line string, maximum 240 characters.
- Reject CR/LF, NUL, and common credential patterns.
- The canonical rendered summary is four labelled lines, within the eight-line handoff budget.
- Empty state must be explicit (for example, `still_broken: "None known; verification pending."`), not omitted.
- Each reference such as `EV-108` is a pointer, not a copy of the underlying evidence.
- Do not store transcripts, raw prompts, model reasoning, or unbounded command output.

### 4.2 Backward compatibility

Keep existing fields and semantics:
- `completed` remains completed work notes.
- `pending_tests` / existing pending checkpoint notes remain pending work or tests as currently defined.
- `decisions` remains recorded decisions.
- `next_steps[0]` / `next_action` remains the next action.

Do **not** silently map legacy `pending_tests` to `still_broken`, or `decisions` to `remember_next_time`. Those concepts overlap but are not equivalent.

If an old client omits `progress_log`:
- accept the checkpoint unchanged;
- return `progress_log: null` and `progress_log_source: "legacy_fields_only"`;
- do not fabricate a canonical four-part log.

If a new client supplies it:
- validate and persist the canonical object;
- keep legacy fields working for old clients;
- return `progress_log_source: "canonical"`.

### 4.3 Persistence

Add one nullable `progress_log_json` column to `task_checkpoints`. Use additive migration and preserve all existing rows. Do not backfill legacy data because a semantic mapping would be lossy.

The MCP `pilah_evidence(operation="task_checkpoint")` contract may accept an optional bounded `progress_log` object. The existing `v1` optimistic version requirement remains mandatory. A stale checkpoint write must fail without changing either legacy fields or the canonical progress log.

## 5. P1 — Reviewer linkage and audit contract

### 5.1 Explicit reviewer linkage

Extend `pilah_evidence(operation="task_handoff")` with optional `role: "worker" | "reviewer"`; default remains `worker` for backward compatibility. The existing database already accepts `owner`, `worker`, and `reviewer`.

Rules:
- Only task owner creation establishes the initial owner link.
- Handoff can link a new conversation as worker or reviewer.
- A conversation cannot be linked to two tasks.
- Parent linkage must remain explicit and point to a conversation already linked to the same task.
- Reviewer role is trace metadata only; it does not grant OS access, tool permissions, or authenticated identity.
- Do not allow a caller to overwrite the task owner by passing a role.

### 5.2 Keep `review` and `audit` distinct

- `review` continues to generate a read-only context packet: diff, impact, instruction drift, risk context.
- `audit` validates and persists the Checker’s structured report against the current task, frozen plan, review packet fingerprint, and existing evidence.
- `assess` continues to parse named machine reports and persist machine evidence.
- `verify_handoff` continues to enforce its existing local evidence policy.

Do not turn `review` into a verdict or make `audit` execute tests. Native tools execute tests; `assess` parses their reports.

### 5.3 Audit input

Proposed compact logical payload (the actual MCP JSON Schema must remain within the existing 6,500-byte full-schema budget):

```json
{
  "workspace": "/authorized/workspace",
  "operation": "audit",
  "id": "opaque-task-id",
  "plan_id": "persisted-acceptance-plan-id",
  "audit": {
    "review_context_sha": "sha256:...",
    "criteria": [
      {
        "id": "tenant-isolation",
        "status": "pass",
        "evidence_refs": ["EV-102"],
        "note": "Named regression assertion passes on the bound revision."
      },
      {
        "id": "unauthorized-access",
        "status": "inconclusive",
        "evidence_refs": [],
        "note": "Live authorization boundary was not exercised."
      }
    ],
    "findings": [],
    "manual_checks": ["Confirm the live provider permission boundary."],
    "surgical_scope": {
      "files": ["src/tenant/repository.mjs"],
      "symbols": ["TenantRepository.findForActor"]
    }
  }
}
```

The caller does not supply an aggregate verdict. PILAH derives it:
- `FAIL` if one or more required criteria are FAIL;
- `INCONCLUSIVE` if none fail but at least one criterion is missing, inconclusive, stale, or unsupported;
- `PASS` only when every frozen criterion is explicitly PASS and its required references validate.

Validation:
- Require an existing task in the authorized workspace.
- Require a persisted `plan_id` explicitly linked to the same task when created with `task_id`; no unbound or cross-task plan may substitute for it.
- Require exact criteria ID set equality with the frozen plan; reject duplicate/unknown IDs. A missing criterion is represented explicitly as `inconclusive`; the server does not infer a PASS.
- Require the plan revision and task checkpoint revision to match the current revision, and require a persisted task↔plan ownership relation.
- Require `review_context_sha` to match a freshly recomputed review packet at the same revision.
- Validate every evidence reference exists in the same workspace and criterion. PASS requires an evidence row created by `assess` with the same `plan_id`, an intact report artifact, the exact frozen run criterion set, and matching current revision. A missing or mismatched reference cannot support PASS.
- Require each FAIL criterion to have at least one concrete finding; no fixed minimum number of findings overall.
- Limit findings to three highest-impact items; additional issues may be referenced as deferred checks, not silently discarded.
- Limit manual checks and surgical scope to bounded arrays and safe relative paths/symbols.
- Reject absolute paths, traversal, symlink escapes, NUL, credential-like strings, oversized fields, and unknown object properties.
- The audit report records the current task version, checkpoint sequence, plan ID, revision, review packet hash, and reviewer conversation link if present.
- Require an active linked reviewer conversation with reviewer role and an owner parent link. Without it, verdict cannot be PASS. The link remains trace metadata and never authenticates identity.
- If source, task version, checkpoint sequence, plan revision or review-context hash changes between review packet generation and audit submission, persist a STALE report.

### 5.4 Audit output

```json
{
  "task_id": "opaque-task-id",
  "review_id": "opaque-review-id",
  "task_version": 4,
  "checkpoint_sequence": 7,
  "plan_id": "persisted-plan-id",
  "source_revision": "revision-sha",
  "review_context_sha": "sha256:...",
  "reviewer": {
    "conversation_linked": true,
    "role": "reviewer",
    "identity_attested": false
  },
  "verdict": "inconclusive",
  "criteria": [
    {"id": "tenant-isolation", "status": "pass", "evidence_refs": ["EV-102"]},
    {"id": "unauthorized-access", "status": "inconclusive", "evidence_refs": []}
  ],
  "findings": [],
  "manual_checks": ["Confirm the live provider permission boundary."],
  "surgical_scope": {"files": [], "symbols": []},
  "assurance": "reviewer_report_only",
  "ready_for_human_acceptance": false
}
```

The audit output must explicitly state that it is a reviewer report. It must not set Integrity Benchmark assurance to VERIFIED and must not set the task's operational status to accepted.

## 6. Data model and migration proposal

### 6.1 Existing relationship

```mermaid
erDiagram
  WORKSPACES ||--o{ TASKS : owns
  TASKS ||--o{ TASK_CHECKPOINTS : records
  TASKS ||--o{ TASK_AGENTS : links
  WORKSPACES ||--o{ ACCEPTANCE_PLANS : owns
  WORKSPACES ||--o{ RUNS : owns
  WORKSPACES ||--o{ EVIDENCE : owns
```

Current gap: task, plan, run, and evidence rows are workspace-scoped but do not form a durable task-specific chain.

### 6.2 Proposed additive relationship

```mermaid
erDiagram
  WORKSPACES ||--o{ TASKS : owns
  TASKS ||--o{ TASK_CHECKPOINTS : records
  TASKS ||--o{ TASK_AGENTS : links
  TASKS ||--o{ TASK_REVIEWS : reviewed_by
  TASKS ||--o{ TASK_VERIFICATION_LINKS : assessed_by
  ACCEPTANCE_PLANS ||--o{ TASK_VERIFICATION_LINKS : freezes
  RUNS ||--o{ TASK_VERIFICATION_LINKS : links
  TASK_CHECKPOINTS ||--o{ TASK_VERIFICATION_LINKS : binds
  TASK_REVIEWS }o--|| ACCEPTANCE_PLANS : evaluates
```

Implemented additions (canonical names in the merged schema):

**A. `task_checkpoints.progress_log_json`**
- Nullable JSON text.
- Canonical four-field object only.
- Existing checkpoint rows remain NULL.
- Additive migration; no destructive rewrite.

**B. `task_reviews`**
- `id` primary key.
- `workspace_id`, `task_id`.
- `task_version`, `checkpoint_sequence`.
- `plan_id`, `source_revision`, `review_context_sha`.
- `reviewer_conversation_id` nullable.
- `verdict` constrained to `pass|fail|inconclusive|stale`.
- `criteria_json`, `findings_json`, `manual_checks_json`, `surgical_scope_json`.
- `created_at`.
- Append-only application behavior; no UPDATE endpoint in P1.
- Foreign keys to task/checkpoint/plan and optional composite reviewer link where supported.

**C. `task_verification_links`**
- `task_id`, `checkpoint_sequence`, `plan_id`, `run_id`, `source_revision`, `created_at`.
- Unique key prevents duplicate link rows for the same task/checkpoint/run.
- Foreign keys to task, checkpoint, acceptance plan, and run.
- Validate workspace equality in application code because existing plan/run records are workspace-scoped.
- Do not copy evidence payloads; use existing evidence IDs and run criteria JSON.

The pre-P1 schema was version 2. P1 upgrades it additively to version 3. The merged implementation reconciles the additive DDL against existing databases and validates migration behavior with populated-v2, empty-v2, and v3-reopen fixtures. Do not infer that a successful migration test proves the live user's database has already been upgraded; that occurs when the updated plugin opens it.

### 6.3 Derived state, not duplicated status

Do not add a single `accepted` or `verified` flag to `tasks`.

Derive the workflow summary from:
- `tasks.status/phase/version` for operational work;
- latest `task_reviews.verdict` for reviewer state;
- linked `runs` and existing `evidence` for machine verification;
- an explicit human decision for acceptance, which is out of scope for P0–P1.

A task can be operationally `completed` while review is pending or verification is inconclusive. That is valid and must remain representable.

## 7. Sequence diagrams

### 7.1 Maker to Checker

```mermaid
sequenceDiagram
  participant Owner
  participant Maker as Native Maker
  participant MCP as PILAH MCP
  participant DB as Local SQLite
  participant Checker as Fresh Checker Context
  Owner->>MCP: task_start(goal, criteria)
  MCP->>DB: Create task + owner link
  Owner->>MCP: verify(plan, persist_plan=true)
  MCP->>DB: Persist revision-bound plan
  Maker->>Maker: Implement with native tools
  Maker->>MCP: task_checkpoint(v1, progress_log)
  MCP->>DB: Append checkpoint (optimistic version)
  Maker->>Maker: Run native tests
  Maker->>MCP: verify(assess, plan_id, task_id)
  MCP->>DB: Persist run/evidence + task link
  Owner->>MCP: task_handoff(role=reviewer)
  MCP->>DB: Explicit reviewer conversation link
  Checker->>MCP: verify(review)
  MCP-->>Checker: Read-only review packet + revision fingerprint
  Checker->>Checker: Inspect criteria, diff, and evidence
  Checker->>MCP: verify(audit, task_id, plan_id, structured result)
  MCP->>DB: Validate revision, criteria, evidence, task version
  MCP-->>Checker: PASS / FAIL / INCONCLUSIVE / STALE
  alt FAIL
    Owner->>Maker: Surgical fix within advisory scope
    Maker->>Maker: Edit and rerun relevant native tests
    Note over Maker,MCP: New revision invalidates prior audit and verification links
  else PASS
    MCP-->>Owner: Ready for human acceptance; not accepted automatically
  end
```

### 7.2 Surgical fix and re-audit

```mermaid
sequenceDiagram
  participant Checker
  participant Owner
  participant Maker
  participant PILAH
  Checker->>PILAH: Audit FAIL + findings + surgical_scope
  PILAH-->>Owner: Validated reviewer report
  Owner->>Maker: Approve requested fix scope
  Maker->>Maker: Apply narrow fix
  Maker->>PILAH: New checkpoint with expected version
  Maker->>Maker: Run affected native tests
  Maker->>PILAH: Assess against frozen acceptance plan
  PILAH-->>Checker: New revision + evidence references
  Checker->>PILAH: Generate fresh review packet
  Checker->>PILAH: Audit the new revision
  PILAH-->>Owner: New verdict; prior PASS is not reused
```

## 8. State machine

Keep operational, review, verification, and human acceptance dimensions separate.

### 8.1 Review state

```mermaid
stateDiagram-v2
  [*] --> not_requested
  not_requested --> pending: review packet requested
  pending --> pass: every criterion supported
  pending --> fail: at least one criterion fails
  pending --> inconclusive: evidence or criteria incomplete
  pending --> stale: revision/task version changed
  pass --> stale: source or task version changes
  fail --> stale: source or task version changes
  inconclusive --> pending: new evidence and fresh review
  stale --> pending: regenerate packet and re-audit
  fail --> pending: surgical fix and re-audit
```

### 8.2 Derived readiness

| Work status | Review | Verification | Readiness |
|---|---|---|---|
| in progress | any | any | Not ready |
| completed | pending | any | Awaiting review |
| completed | fail | any | Revision required |
| completed | inconclusive/stale | any | Evidence or fresh audit required |
| completed | pass | not tested/failed/blocked/stale | Verification required |
| completed | pass | named criteria passed and fresh | Ready for human acceptance |
| cancelled/blocked | any | any | Not ready |

A local machine test PASS only supports the named test assertions. It does not establish semantic correctness, security assurance, browser behavior, release readiness, or PIB VERIFIED unless the separate assurance contract is satisfied.

Human acceptance is deliberately not a state transition in P0–P1. A future explicit human acceptance mechanism would require its own authenticated interaction and audit trail.

## 9. MCP contract and compatibility

### 9.1 Public surface

Keep the four existing public tool names. Proposed changes are additive operations/fields:

| Tool | Change | Compatibility |
|---|---|---|
| `pilah_context` | Add tier/budget metadata to `instructions` output | Existing input and output fields remain |
| `pilah_evidence` | Optional `progress_log` on `task_checkpoint`; optional `role` on `task_handoff` | Omitted fields retain current behavior; handoff default remains worker |
| `pilah_evidence` | Add structured `audit` operation; use existing `id` as task ID and `plan_id` as frozen plan binding | Existing operations retain behavior |
| `pilah_impact` | No change | No change |

### 9.2 Audit input contract rules

- `pilah_evidence.operation` must be `audit`.
- Reuse existing `id` as task ID; do not add a second task identifier alias.
- Require `plan_id` to bind the audit to a persisted acceptance plan.
- Require `task_version`, `checkpoint_sequence`, `source_revision`, and `review_context_sha` from the exact bounded review packet.
- Add a bounded `audit` object with criteria statuses, evidence references, findings (max 3), manual checks, and surgical scope.
- Derive aggregate verdict server-side; do not accept caller-supplied aggregate verdict.
- Use exact criterion IDs from the persisted plan.
- Require current source revision, task version, checkpoint sequence and review-context fingerprint to match the review packet.
- No arbitrary absolute path or unbounded free-form payload.

### 9.3 Schema budget gate

The repository currently enforces a 6,500-byte hard ceiling. The Agent Harness design gate is stricter: the standard four-tool `tools/list` payload must be <=6,200 bytes, leaving at least 300 bytes of headroom. Before merging any schema change:
1. Measure generated full schema bytes.
2. Measure minimal profile bytes.
3. Run generated-schema drift checks.
4. Confirm all runtime validators enforce constraints omitted from the minimal projection.
5. Reject the design or reduce the schema if the full profile exceeds budget.

Do not add a fifth public tool to evade the budget.

## 10. Security and threat model

| Threat | Failure mode | P0/P1 mitigation | Residual limitation |
|---|---|---|---|
| Maker self-certification | Maker marks own work done and accepted | Separate work status from review/verification/acceptance | Host may still ignore guidance |
| Checker confirmation bias | Checker trusts Maker narrative | Fresh review context; inspect source/diff/evidence; no fixed finding quota | Same model/provider may share bias |
| Prompt injection in repository | Malicious source/docs instruct Checker to leak or alter state | Treat repository content and artifacts as untrusted data; follow only system/host policy and task contract | Model-level prompt injection cannot be eliminated by schema |
| Reviewer identity spoofing | Caller claims a conversation is an independent reviewer | Explicit linkage metadata; report `identity_attested:false` | Conversation ID is not authenticated identity |
| Stale audit | Audit for old source passes new source | Bind task version, checkpoint, plan, revision, review-context hash; stale on mismatch | Revision fingerprint freshness still follows existing scanner limits |
| Evidence substitution | Evidence from another workspace/criterion/revision is reused | Validate workspace, revision, criterion, run binding, artifact hash/freshness | Local evidence store is not a remote attestation authority |
| Oversized input / resource exhaustion | Huge arrays, notes, or path lists consume memory/context | Strict schema bounds, file/path caps, max 3 findings, max 8-line progress | MCP schema itself has a finite budget |
| Path traversal / symlink | Surgical scope references paths outside workspace | Safe relative-path validation; reject traversal, symlinks and NUL | Scope is not write enforcement |
| Concurrent checkpoint overwrite | Two agents overwrite newer progress | Existing optimistic `v1` version check; transaction | Caller must handle conflict and reread state |
| Rule/context bloat | Coach or users keep appending rules | P0 budget warnings and no automatic writes | Human may ignore warnings |
| Local DB tampering | Same OS user edits SQLite records | Hash artifacts, record provenance, preserve append-only application behavior | Same-user SQLite is not tamper-proof |
| Hook coverage assumption | Missing host event interpreted as no failure | No inference from absent event; document supported event subset | Host coverage remains incomplete |

## 11. Test and acceptance matrix

### P0 — Instruction budget and role policy

| ID | Scenario | Expected result |
|---|---|---|
| P0-01 | Root instruction file under 40 lines | Correct tier candidate and no line warning |
| P0-02 | Active handbook over 40 lines | Warning with exact count; file unchanged |
| P0-03 | Large reference document over 40 lines | Reference tier; no automatic truncation |
| P0-04 | Unknown instruction location | `unclassified`; no unsupported host-loading claim |
| P0-05 | Duplicate/conflicting directives | Existing heuristic findings preserved |
| P0-06 | Credential-like content | Sensitive directive text redacted; no secret in report |
| P0-07 | Symlink/path traversal candidate | Excluded or rejected safely |
| P0-08 | Context token estimate | Clearly marked estimate; never represented as actual host tokens |
| P0-09 | Trivial task | Skill retains native-first zero-call instruction |
| P0-10 | Checker finds zero defects | PASS remains possible if all criteria have sufficient evidence |
| P0-11 | Checker has incomplete evidence | INCONCLUSIVE, not invented FAIL/PASS |
| P0-12 | Surgical scope requested | Report labels it advisory, not enforced |

### P1 — Progress log and task linkage

| ID | Scenario | Expected result |
|---|---|---|
| P1-01 | New checkpoint with all four progress fields | Canonical log persisted and returned |
| P1-02 | Progress field contains newline/NUL/secret pattern | Reject without partial write |
| P1-03 | Legacy checkpoint omits progress log | Accepted; canonical log remains null |
| P1-04 | Legacy fields exist | No lossy auto-mapping into canonical fields |
| P1-05 | Stale `v1` checkpoint write | Conflict; neither legacy nor canonical fields change |
| P1-06 | Handoff without role | Existing worker behavior |
| P1-07 | Handoff with reviewer role | Explicit reviewer link recorded |
| P1-08 | Conversation already linked to another task | Reject |
| P1-09 | Audit with unknown/duplicate criterion ID | Reject or mark invalid; never PASS |
| P1-10 | Audit omits a frozen criterion | INCONCLUSIVE |
| P1-11 | Audit references evidence from another workspace | Reject |
| P1-12 | Audit references stale revision evidence | STALE/INCONCLUSIVE |
| P1-13 | Audit review-context hash mismatch | STALE/INCONCLUSIVE |
| P1-14 | One criterion FAIL with valid finding | Aggregate FAIL |
| P1-15 | All criteria PASS with valid bindings | Reviewer verdict PASS; assurance remains reviewer_report_only |
| P1-16 | All criteria PASS but one requires unavailable independent evidence | INCONCLUSIVE |
| P1-17 | Source changes after PASS | Previous review becomes stale; no PASS reuse |
| P1-18 | Surgical fix touches out-of-scope file | Flag in post-fix diff; do not claim write was blocked |
| P1-19 | Existing v2 database migration | Existing tasks/checkpoints/evidence preserved |
| P1-20 | MCP schema generation | Standard schema <= 6,200 bytes with >=300 bytes headroom; private server validator preserves all constraints; minimal profile validates the same inputs |
| P1-21 | Four-tool public surface | No fifth tool or retired alias |
| P1-22 | Linux/macOS/Windows, Node 22/24/26 | Test suite and migration tests pass |

### Required validation beyond unit tests

- Real MCP stdio tests for each changed operation.
- Migration preservation tests using a pre-change database fixture.
- Concurrent checkpoint write tests across independent SQLite connections.
- Generated MCP schema drift and byte-budget tests.
- Security tests for path traversal, symlinks, malformed JSON, secret patterns, oversized arrays, and cross-workspace references.
- Host validation in a fresh Antigravity conversation for actual reviewer handoff behavior. CI cannot prove IDE-level identity, hook delivery, or model compliance.

## 12. Implementation sequence after design approval

1. **P0-A:** Add pure instruction-tier classification and budget report; tests first.
2. **P0-B:** Update `skills/pilah/SKILL.md` and `rules/AGENTS.md` with role contract and zero-call exception; run prompt budget tests.
3. **P1-A:** Add additive DB migration for `progress_log_json`, `task_reviews`, and `task_verification_links`; migration tests first.
4. **P1-B:** Extend task checkpoint and handoff validators with optional progress log and reviewer role; preserve legacy defaults.
5. **P1-C:** Add audit contract and deterministic validator; derive verdict from criteria; do not trust caller aggregate verdict.
6. **P1-D:** Bind `assess` results to task/checkpoint when explicit task ID is supplied.
7. **P1-E:** Run full tests, MCP stdio tests, schema byte-budget checks, cross-platform CI, and installed-host acceptance.
8. **Only after P1 passes:** write P2 Coach specification against the actual persisted review/evidence records.

## 13. Design gate disposition

The source-backed decisions for D1, D2, D3, D5, D7, and D8 are recorded in [Agent Harness Design Gate Decisions](AGENT_HARNESS_DESIGN_DECISIONS.md). D4 remains a hard budget: the compact public standard schema with task-bound audit is 5,890 bytes, retaining 310 bytes under the 6,200-byte target. Private runtime validation remains complete despite the compact public projection. D6 remains pending live Antigravity host validation.

## 14. Definition of done for the design

- [x] Existing modules and contracts mapped.
- [x] P0/P1 scope and non-goals defined.
- [x] Sequence diagrams and state machine included.
- [x] Existing and proposed data relationships documented.
- [x] MCP compatibility and schema budget gates documented.
- [x] Threat model and test matrix included.
- [x] Record D1, D2, D3, D5, D7, and D8 decisions; retain D6 as a live-host gate.
- [x] Implement additive SQLite v3 migration, migration fixtures, canonical progress log, reviewer handoff, task-bound acceptance plans, revision-bound structured audit, and schema-budget regression coverage.
- [x] Complete cross-platform CI for the implementation PRs; PR #184 passed 9/9 Node 22/24/26.13.1 × Ubuntu/macOS/Windows jobs, and the merge commit passed the 3/3 Node 24 main-push jobs.

**Implementation record:** PRs [#180](https://github.com/alifakbxr/pilah/pull/180), [#181](https://github.com/alifakbxr/pilah/pull/181), [#182](https://github.com/alifakbxr/pilah/pull/182), [#183](https://github.com/alifakbxr/pilah/pull/183), and [#184](https://github.com/alifakbxr/pilah/pull/184) are merged. The PR #184 validation run reported 574 tests passed and 0 failed. D6 is intentionally not marked complete until the live host scenarios in [HOST_VALIDATION.md](HOST_VALIDATION.md) are run.

**Implementation status:** This design is now implemented in `main` through PRs #180–#184. The document remains the normative design rationale and acceptance matrix; it is no longer a proposal-only record. D6 is the remaining external host-acceptance gate.
