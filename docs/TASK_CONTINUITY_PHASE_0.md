# PILAH Task Continuity Engine — Phase 0 Architecture & Failure Analysis

**Audit baseline:** `main` at `7b04f04ad33331425d43dbff4952215421ed0db8`  
**Audit type:** Read-only source and contract audit  
**Status:** Phase 0 source audit complete; installed-host validation not performed  
**Scope:** Recovery lifecycle, SQLite persistence, scanner/cache behavior, graph revisions, MCP contracts, Antigravity hooks, and failure scenarios.

## 1. Executive decision

Build Task Continuity as an **adaptive, task-scoped persistence and recovery layer** on top of existing PILAH infrastructure.

Do not build a generic transcript memory system, do not duplicate model recovery, and do not claim control over Antigravity's internal subagent lifecycle.

The existing `recovery_checkpoints` feature is an explicit, conversation-scoped note store. It is useful as a compatibility surface, but it is not a task registry and does not provide cross-conversation continuation.

The highest-priority technical issue is confirmed: both `save_checkpoint` and `model_recovery` currently request a full integrity sync. This gives conservative source freshness, but can reread every eligible source file during checkpoint save and recovery. The implementation must preserve a safe freshness contract while adding a separately named, bounded fast-recovery path.

## 2. Existing architecture inventory

### 2.1 Existing recovery and persistence

| Component | Current behavior | Continuity implication |
| --- | --- | --- |
| `src/model-recovery.mjs` | Stores sanitized model failure category and explicit notes keyed by workspace + conversation | Keep model incident advice separate from task state |
| `recovery_checkpoints` | Stores revision ID, summary, completed, next steps, decisions and pending tests; one row per workspace + conversation | Reuse or migrate notes, but add task identity separately |
| `model_recovery_state` | Stores model name, incident category/confidence/timestamp and notice signature per conversation | Not a task-progress table |
| `side_questions` | Stores optional side-question metadata and parent conversation ID | Not a parent/child agent registry |
| `active-session.json` | Stores latest session and bounded workspace-to-conversation metadata | Not durable task identity; latest-session ambiguity exists |
| `pilah_evidence(save_checkpoint)` | Explicit user/agent-invoked checkpoint operation | No automatic task lifecycle or checkpoint trigger |
| `pilah_evidence(model_recovery)` | Returns notes and revision freshness warning | No automatic task resume or handoff |

SQLite schema is currently version 1 with additive runtime migrations. Existing checkpoint columns `decisions_json` and `pending_tests_json` are added for older databases. New work must preserve existing rows and must not repurpose the schema version or conversation primary key incompatibly.

### 2.2 Scanner and revision behavior

Relevant path:

1. `Engine.evidence()` classifies operations and determines whether a live revision is required.
2. `save_checkpoint` and `model_recovery` are included in `needsLiveRevision`.
3. These operations call `this.sync(workspace, {verifyIntegrity:true})`.
4. `Engine.sync()` loads the cached file rows, but passes `cachedFiles:null` to `discover()` when `verifyIntegrity` is true.
5. `discover()` therefore reads eligible source files instead of reusing cached hashes, subject to scanner file/byte limits.
6. The snapshot combines Git HEAD and the discovered file snapshot. If the snapshot is unchanged, the existing graph/index can be reused; a full graph rebuild is not inevitable.

**Confirmed consequence:** integrity verification rereads source content; it does not necessarily rebuild the graph. The current implementation is conservative but potentially expensive for large workspaces.

The normal cached scan reuses a file only when cached metadata matches mtime, ctime and size, with additional exclusions for package manifests and generated report JSON. Metadata reuse is a performance optimization, not cryptographic proof that arbitrary filesystem changes are impossible.

### 2.3 Graph and impact

- `files`, `nodes` and `edges` are revision-scoped workspace index data.
- The graph is derived from static scanning and has known heuristic limitations.
- `pilah_impact` currently performs `sync(..., {verifyIntegrity:true})`.
- Impact cursors pin the source revision and query scope.
- A task checkpoint currently stores only a workspace revision ID; it does not store a bounded set of inspected file hashes, graph dependencies, or evidence provenance.

Continuity must not treat a prior graph answer as valid merely because one referenced file hash is unchanged. Its validity may depend on imports, configuration, manifests, graph edges, or task assumptions.

### 2.4 Hooks and session identity

Current plugin `hooks.json` registers:

- `PreInvocation`: Skill guidance.
- `SessionStart`: session metadata recording.
- `PreToolUse`: targeted native test-command preflight.
- `PostToolUse`: selected command, view-file and file-edit events.

The general hook does not observe every model action or every tool call. There is no documented task-start, task-complete, subagent-created, subagent-resumed, or subagent-killed event in the current PILAH contract.

`recordActiveSession()` records `conversationId`, workspace paths, cwd, optional transcript path and timestamps. It retains one `latest` entry and a bounded `byWorkspace` map. It does not persist a stable task ID or an authoritative parent-child agent relationship.

The MCP server's active-session resolver deliberately returns no active session when multiple distinct conversation IDs coexist in the workspace map. This is a fail-closed safeguard against attributing one caller's session to another, but it also means shared-server active-session inference cannot be the foundation of cross-agent task routing.

The opt-in Context Guardian is a separate, default-disabled PreInvocation advisor. It uses `initialNumSteps` and `invocationNum` as heuristics, does not read transcripts, does not persist task state, and does not measure active context tokens. It must remain separate from Task Continuity.

### 2.5 MCP surface

PILAH currently exposes four public tools: `pilah_context`, `pilah_impact`, `pilah_verify`, and `pilah_evidence`.

The existing evidence tool already contains explicit `save_checkpoint` and `model_recovery` operations. A future task API should remain progressive-disclosure and should not create multiple eager tool schemas without evidence that they are needed.

A task ID must be passed explicitly by the caller. Do not infer the calling conversation from a shared global active-session file when multiple sessions may exist.

## 3. Confirmed gaps

| ID | Gap | Priority | Evidence / impact |
| --- | --- | --- | --- |
| G01 | No durable task ID independent of conversation ID | P0 | Checkpoint primary key is workspace + conversation |
| G02 | No task lifecycle or explicit task status/phase | P0 | Existing notes are not a state machine |
| G03 | Checkpoint and recovery force full integrity sync | P0 | Eligible files are reread on each call |
| G04 | No checkpoint-scoped file hash/evidence manifest | P0 | Cannot selectively validate prior observations |
| G05 | No dependency-aware invalidation contract for recovered context | P0 | Graph/impact may be stale relative to changed dependencies |
| G06 | No portable, validated cross-agent handoff contract | P1 | Side-question parent IDs are not agent/task ownership |
| G07 | No reliable subagent lifecycle identity in current hook contract | P1 | Cannot assume subagent ID or event coverage |
| G08 | No repeated-work/loop detector | P1 | No operation history tied to task progress |
| G09 | No independent completion verification linked to task milestones | P1 | Checkpoint notes correctly remain `verified:false` |
| G10 | No measured recovery cost or reset-injection benchmark | P1 | No evidence of net token/quota savings |

## 4. Architecture decisions

### AD-01 — Task identity is explicit and independent

Introduce a stable opaque `task_id` scoped to an authorized workspace. Conversation IDs are agent/session observations linked to a task, not task identity.

Do not derive task identity from prompt text, model name, transcript contents, or a guessed parent conversation.

### AD-02 — Preserve the existing checkpoint contract

Keep `save_checkpoint` and `model_recovery` backward-compatible during the transition. Existing callers and stored records must continue to work.

A migration may link a legacy checkpoint to a task only through an explicit, unambiguous user/agent-supplied mapping. Never auto-merge checkpoints merely because their summaries look similar.

### AD-03 — Separate freshness assurance levels

Define two distinct recovery paths:

- **Fast recovery:** validate the task record and only the checkpoint's bounded source references, plus the minimum workspace/Git metadata required by the contract. Return `freshness: partial` or `unknown` when full workspace integrity was not checked.
- **Full verification:** perform the existing integrity sync and return a workspace-wide revision/freshness result.

Never label fast recovery as workspace-wide current. Never silently downgrade a full-freshness request to metadata-only validation.

### AD-04 — Evidence-backed incremental invalidation

Each reusable context observation must carry bounded provenance, at minimum:
- normalized workspace-relative path;
- content digest and byte size;
- source revision at observation time;
- observation kind/scope;
- relevant dependency/configuration references where known;
- creation time and validity status.

Reuse only when all required references remain valid. If dependency resolution is uncertain, invalidate conservatively and ask for targeted reinspection.

### AD-05 — Handoff is a portable data contract, not orchestration

A handoff packet contains objective, constraints, completed claims, pending work, decisions, relevant references, known risks, next action and verification requirements.

The receiving agent must revalidate the packet's references. PILAH does not create, wake, kill, or schedule Antigravity subagents.

### AD-06 — Completion is claim/evidence separated

Store agent-reported completion separately from verification evidence. A task milestone may be marked:
- `reported_complete`;
- `verified`;
- `blocked`;
- `superseded`;
- `unknown`.

Only verification evidence from the existing verification system can support a verified milestone. A green local test report is not automatically independent acceptance.

### AD-07 — Adaptive activation

Use minimal overhead for simple tasks. Enable task persistence when deterministic signals indicate multi-step or multi-file scope, high impact/risk, explicit handoff, or user opt-in. The model's own assertion that a task is complex is not sufficient by itself.

### AD-08 — Loop detection is advisory

Detect repeated reads, repeated identical failures, repeated full scans, or phase regression only when task identity and source/input fingerprints establish that the work is redundant. Emit bounded advice; do not block native operations.

### AD-09 — Privacy by default

Persist operational facts and evidence references, not chain-of-thought or full conversation transcripts. Reuse existing secret screening and workspace authorization. Keep retention bounded and workspace-scoped. Do not add automatic transcript ingestion.

## 5. Proposed logical data model

This is a contract proposal, not an approved SQL migration.

- `tasks`: task ID, workspace ID, status, phase, goal summary, complexity/activation reason, created/updated timestamps, latest checkpoint sequence.
- `task_agents`: task ID, observed conversation ID, optional observed parent conversation ID, role, relation confidence, status, first/last seen timestamps.
- `task_checkpoints`: task ID, sequence, source revision, bounded state JSON, handoff summary, created timestamp.
- `task_context_refs`: checkpoint/task ID, relative path, digest, size, observation kind, source revision, dependency fingerprint, validity state.
- `task_events` (optional): bounded allowlisted event type, input/source fingerprint, result category, timestamp; no raw tool args/results or prompts.

Prefer a normalized schema where queries and constraints justify it. Do not create all five tables automatically: Phase 1 should choose the minimum schema after checking SQLite transaction, concurrency, retention and migration behavior.

## 6. Reset and failure scenarios

| ID | Scenario | Required behavior |
| --- | --- | --- |
| F01 | Same conversation resumes after interruption | Find task only through explicit task linkage; load bounded checkpoint |
| F02 | New subagent conversation receives a handoff | Link new observed conversation to same task only with explicit task ID |
| F03 | Parent conversation is unavailable | Task remains recoverable without parent transcript |
| F04 | Subagent is idle and later resumed | Do not duplicate agent/task records; revalidate source refs |
| F05 | Subagent is killed and replaced | New agent gets portable handoff; old conversation remains historical |
| F06 | Referenced file content changed | Invalidate that reference and dependent observations |
| F07 | Unrelated file changed | Fast recovery may reuse unaffected refs but must not claim full workspace freshness |
| F08 | Git branch/HEAD changed | Invalidate branch/revision-sensitive observations and require explicit policy |
| F09 | Manifest, lockfile or config changed | Invalidate affected dependency/context conclusions |
| F10 | Two agents modify overlapping files | Detect revision conflict; no silent last-writer-wins checkpoint |
| F11 | Two tasks run in one workspace | Keep task state isolated; do not infer task from latest session |
| F12 | Checkpoint contains secrets | Reject or redact under the established security contract; never echo secret |
| F13 | SQLite busy/crash during checkpoint | Transaction is atomic; previous valid checkpoint remains readable |
| F14 | Old DB has only legacy recovery tables | Additive migration; preserve checkpoint rows and existing schema compatibility |
| F15 | Checkpoint is too old or references deleted files | Return stale/partial and request targeted reconstruction |
| F16 | Repeated identical tool failure | Warn only when same task, same operation/input fingerprint, and no meaningful state change |
| F17 | Agent claims completion without tests | Keep reported completion unverified |
| F18 | Hook omits conversation/agent metadata | Do not guess; explicit MCP task ID remains the source of linkage |

## 7. Phase 1 acceptance criteria

Phase 1 must not begin implementation until these contracts are accepted:

1. A task ID is stable across conversation changes and unique within the workspace boundary.
2. Legacy checkpoint read/write behavior remains compatible.
3. Task creation, checkpoint update and agent linkage are transactional.
4. Concurrent checkpoint writes have explicit conflict handling; stale sequence updates cannot silently overwrite newer state.
5. Task and checkpoint payloads are bounded and secret-screened.
6. A task can be resumed using only its task ID and authorized workspace, without reading a transcript.
7. Unknown or ambiguous agent linkage never attaches a conversation automatically.
8. Completion claims remain unverified until linked evidence is assessed.
9. Retention limits and deletion semantics are documented and tested.
10. Existing database fixtures migrate without data loss.

## 8. Phase 2 acceptance criteria

1. Fast recovery does not run a workspace-wide content scan by default.
2. Fast recovery validates every referenced file before reuse.
3. Dependency/configuration changes invalidate dependent context.
4. Git branch/HEAD changes follow an explicit invalidation policy.
5. Incomplete validation is reported as partial/unknown, never current.
6. Full verification retains the existing integrity guarantee.
7. Tests cover same-size edits, restored timestamps, deleted/renamed files, symlinks, ignored files, oversized files, incomplete scans and concurrent modifications.
8. Telemetry distinguishes files read, bytes read, references reused, references invalidated and full scans.

## 9. Benchmark design

Compare three modes on identical tasks and host settings:

- A: native Antigravity, no PILAH continuity;
- B: current PILAH with explicit conversation checkpoint;
- C: PILAH task continuity with adaptive activation and incremental recovery.

Inject interruption after research, during implementation, before tests and during verification. Include same-session resume, new-agent handoff, changed dependency, branch switch and concurrent edit cases.

Record:
- model/provider-reported token usage when actually available;
- tool calls and repeated file reads;
- source bytes read and full-scan count;
- checkpoint write overhead;
- recovery latency;
- task completion and verification outcomes;
- stale/false-resume rate;
- invalidation precision and recall.

Do not use local token estimates as billed tokens. Do not infer weekly quota savings from a single quota percentage or compare unmatched tasks/models.

## 10. Host validation boundary

The repository source and synthetic tests cannot establish:
- whether installed Antigravity App, IDE and CLI deliver identical hook payloads;
- whether subagent sessions inherit the plugin MCP server or skills;
- whether subagent conversation IDs are exposed consistently;
- whether lifecycle events exist beyond documented hook events;
- real parent/subagent reset and handoff behavior;
- end-to-end recovery latency in the user's installed environment.

These require operator-run host probes with sanitized metadata only. No transcript body, prompt, source content, credential, or private brain archive should be exported.

## 11. Phase 0 completion checklist

- [x] Audit current checkpoint and model recovery implementation.
- [x] Audit SQLite schema and additive migrations.
- [x] Audit scanner cache and full-integrity path.
- [x] Audit graph/revision and impact freshness behavior.
- [x] Audit hook event coverage and session identity.
- [x] Audit current MCP tool contract.
- [x] Identify confirmed gaps and architectural boundaries.
- [x] Define reset/failure scenarios and Phase 1/2 acceptance criteria.
- [ ] Run local repository test suite and instrumented recovery benchmark.
- [ ] Validate installed Antigravity IDE/App/CLI and parent/subagent hook payloads.

**Phase 0 outcome:** architecture and source-level failure analysis are complete. Runtime measurements and installed-host behavior remain explicit blockers, not assumed successes.
