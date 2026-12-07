# PILAH — MCP contracts and data dictionary

The four public and callable MCP tools are exclusively `pilah_context`, `pilah_impact`, `pilah_verify` and `pilah_evidence`. Retired product/tool aliases are not registered or callable. Existing user settings, workspace grants, release trust files and databases are read only as migration sources; new writes use PILAH paths and `pilah.sqlite`.

**Executable source of truth:** [`src/tools.mjs`](../src/tools.mjs), [generated MCP schema](../schemas/mcp-tools.json), [SQLite DDL](../schemas/database.sql), [plugin manifest](../plugin.json), [hooks](../hooks.json). Current contracts supersede historical examples in earlier audit notes. Documentation is not an executable verifier.

## MCP surface

Four public, JSON-RPC 2.0 **stdio** tools. Every tool requires an authorized absolute `workspace`. The optional `PILAH_MCP_SCHEMA_PROFILE=minimal` setting changes only the host-facing JSON Schema projection; it does not add alternate tool names.

| MCP tool | `action` / `operation` | Meaning |
| --- | --- | --- |
| `pilah_context` | `inspect`, `query`, `batch_query`, `instructions`, `plan`, `slices`, `freshness`, `tokens`, `skeleton`, `orchestration` | Code inventory, budgeted graph-ranked context plan, bounded multi-file source slices, adaptive task workflow phases, instruction quality audit and revision-bound learning proposals, tokens and native orchestration advice |
| `pilah_impact` | `changed`, `depth` (1–4), `summary`, `cursor` | Revision- and scope-pinned 25 affected / 10 tests per page; static uncertainty remains |
| `pilah_verify` | `plan`, `review`, `assess`, `verify_handoff`, `assess_release`, `assess_semantic`, `assess_browser` | Test planning, scoped local machine results, independent signed release assessment |
| `pilah_evidence` | `list`, `runs`, `incidents`, `record_incident`, `add_hypothesis`, `assess_hypothesis`, `hypotheses`, `delete_incident`, `side_questions`, `record_side_question`, `artifact_versions`, `artifact_diff`, `snapshot_artifact`, `task_start`, `task_checkpoint`, `task_status`, `task_handoff`, `audit`, `task_context_capture`, `task_context_restore`, `task_loop_check`, `save_checkpoint`, `model_recovery`, `tool_recovery` | Revision-bound evidence, structured append-only Checker reports, task/checkpoint/plan/run links, incident hypotheses and bounded recovery guidance |

The public operation enums above reflect current `src/tools.mjs`. No retired product tool aliases are accepted; unknown tool names fail closed. PILAH cannot launch native commands, edit project source, run browsers, force model selection or guarantee upstream agent obedience.


### Durable task continuity (Phase 1)

The task operations are explicit and workspace-scoped. Task identity is a generated opaque ID, independent of conversation IDs. The compact MCP contract reuses existing bounded fields: `id` carries the task ID, `task_summary` carries the goal, `criteria` carries up to 12 acceptance notes at task start, `v1` carries the expected task version, `status` carries a phase or task status, and the first `next_steps` entry carries the next action. A conversation is linked only when the caller explicitly supplies it; handoff never infers parent/child relationships from the active-session file.

### Structured Checker audit

Use `pilah_evidence(operation="audit")` with the existing task `id`, persisted `plan_id`, and a bounded `audit` object. Create the persisted plan with `pilah_verify(operation="plan", persist_plan=true, task_id=...)` to record an explicit task↔plan ownership link. The audit pin carries `task_version`, `checkpoint_sequence`, `source_revision`, and the `review_context_sha` returned by `pilah_verify(operation="review")`. An unbound plan or a plan owned by another task cannot be audited.

The persisted plan descriptions must exactly match the ordered acceptance criteria frozen at task creation. Audit criteria must use the exact plan IDs. PASS requires matching evidence IDs from `pilah_verify(operation="assess", plan_id=...)`; the evidence metadata and run must bind the same plan, criterion, workspace and revision, and the report artifact hash must still match. Local named tests cannot PASS browser, visual, hardware, security or independent criteria.

FAIL requires at least one concrete finding with a current indexed relative path, line, failure mechanism and impact. Findings are capped at three. Manual checks are recorded as Checker claims with a timestamp and provenance; they cannot satisfy evidence requirements. Surgical scope is advisory only.

The active conversation must be explicitly linked to the task with reviewer role and an owner parent link before the report can PASS. This is trace metadata, not authentication: `identity_attested` is always false. The server derives the aggregate verdict, appends the report, and links supporting runs. A report is never Integrity Benchmark VERIFIED or human acceptance.

- `task_start`: create a task with bounded `task_summary`, optional phase in `status`, up to 12 string `criteria`, and optional owner `conversation_id`.
- `task_checkpoint`: append a revision-labelled checkpoint using optimistic `v1`; stale writes fail with a version conflict. Use `status` for the phase or task status, and `next_steps[0]` for the next action.
- `task_status`: retrieve a task by explicit `id` or an explicitly linked `conversation_id`.
- `task_handoff`: explicitly link a receiving `conversation_id` to task `id` as a worker. If a parent is supplied, it must already be linked to that task.

Task goals, next actions and notes are bounded and screened for common credential patterns. Task retention is capped at 50 tasks per workspace and 20 checkpoints per task. Workspace deletion cascades task records. Task state stores operational notes only, never transcripts or model reasoning.

**Freshness boundary:** task operations use the currently stored workspace revision metadata and do not trigger a full source scan. A checkpoint's `source_revision` is a reference, not proof that all workspace files are current. Task status and checkpoint results always report `verified:false`; Phase 2 adds opt-in file-hash snapshots for selected files and indexed direct imports; restore validates only that bounded snapshot. It does not prove workspace-wide freshness, automatically inject source into the model context, detect all dynamic dependencies or orchestrate agent lifecycle. Phase 3 adds separate, bounded activity signals; those are not a complete execution trace.

### Activity-based loop detection (Phase 3)

`task_loop_check` is an on-demand analysis of bounded metadata observed from native `PostToolUse` events. It requires an explicit task `id`; the event's conversation must already be linked to that task by `task_start` or `task_handoff`. The analysis window is fixed at 30 minutes to keep the MCP contract small.

The hook records only supported file read/write and terminal tool events. It stores a SHA-256 fingerprint of the relative file path or normalized command, tool name, outcome, optional error fingerprint, conversation/task IDs and timestamp. Raw paths, command text, error bodies, source content and transcripts are not stored. Retention is capped at 200 events per task. Unsupported tool names, unlinked conversations, unsafe/out-of-workspace paths and missing targets are ignored.

The analysis compares events after the latest task checkpoint and reports advisory signals for repeated file reads, repeated edits, repeated failing commands, recurring error fingerprints, or high activity without a checkpoint. It does not automatically stop, retry, interrupt, or reassign agents. It cannot see tool activity the host does not expose through supported events, and it is not a complete execution trace or proof of wasted tokens. Checkpoint progress before repeating work; use the signal as a prompt to inspect evidence, not as an automatic verdict.

### Scope binding and privacy (19 November re-audit)

`persist_plan` (Boolean, default `false`) on `pilah_verify(operation="plan")` stores the entire user-authored acceptance matrix in private SQLite, hashed and bound to the current source revision. The result includes a `plan_id` (or `null` when disabled), `scope_bound` and `scope_persisted`. This is an explicit **local-content retention** opt-in.

Pass `plan_id` on `pilah_verify(operation="assess")`. Provide evidence bindings by `id` (`artifact`, exact `test_name` or `blocked`); the stored Given/When/Then and required evidence type cannot be replaced. Omitted required cases appear as `not_tested`; an outdated plan becomes `stale`, and unexpected IDs or mutated expectations are rejected. After changing source code, explicitly **reissue the identical frozen requirements** with `pilah_verify(operation="plan",plan_id="<old-id>",persist_plan=true,criteria=[])`. This creates a new plan ID at the current revision, resets every case to `not_tested`, and never asserts that tests ran. If a stored criterion explicitly pins a different `source_revision`, reissuing fails closed and the user must review and recreate that requirement with its new revision. Without `plan_id`, a standalone assessment remains backwards compatible but reports `scope_bound:false` and cannot know the original mandatory scenario list.

`verify_handoff` enforces the **same local evidence-kind policy** as `assess`. For browser/visual/hardware/security/independent criteria, named local reports and native hook records never produce `verified:true`. The `verified_scope` field is limited to **named local machine assertions**, with `independently_attested:false`.

PostToolUse native test provenance is **fail-closed**: only an unambiguous numeric exit code zero, without tool error, may set `succeeded:true`. A missing, malformed, conflicting or nonzero exit status does not authenticate a native test run.

Automatic full-content brain Markdown snapshots are **disabled by default**; opt in with `node scripts/pilah.mjs artifact-autosnapshot on` and disable with `off`. Opt-in stores raw local artifact content; disabling does not erase previous versions. User-invoked `snapshot_artifact` is separate.

### Verification plan: typed acceptance

`pilah_verify(operation="plan",criteria=[...])` accepts up to 40 strings (legacy) or objects. **Typed** criteria include:

| Field | Requirement |
| --- | --- |
| `id` | Unique non-empty string, <=160 chars |
| `description` | Optional display label |
| `given`, `when`, `then` | **Required**, 1–200 chars each, when `evidence_type` is supplied |
| `evidence_type` | `build`, `unit`, `integration`, `browser`, `visual`, `hardware`, `security` or `independent` |
| `viewport`, `ui_state`, `reference` | Required for `browser` and `visual` typed scenarios |
| `negative` | Optional Boolean indicating an adversarial/negative path |
| `source_revision` | Optional bounded source revision to bind during assessment |
| `artifact`, `test_name` | For `assess`: relative machine report file + exact testcase name (no wildcard for typed criteria) |
| `blocked` | Explicitly identify inaccessible execution environment |

Example for a native browser acceptance **plan**:

```json
{
  "workspace": "/authorized/project",
  "operation": "plan",
  "criteria": [
    {
      "id": "cart-error-mobile",
      "given": "User has a pending order",
      "when": "The payment API fails",
      "then": "A recoverable error appears and no paid order is persisted",
      "evidence_type": "browser",
      "viewport": "375x812",
      "ui_state": "API failure",
      "reference": "Checkout acceptance spec",
      "negative": true
    }
  ]
}
```

A plan returns `not_tested` plus `completion.fully_verified:false`. For `assess`, supply criteria with explicit `id`, relative `artifact` and `test_name`. Named JUnit/TAP/JSON machine outcomes may pass **only their exact local test assertions**; they do **not** authenticate what a browser or printer truly did. Typed `browser`, `visual`, `hardware`, `security` and `independent` cannot PASS from an ordinary local report. An explicit `source_revision` mismatch is `stale` in the criterion output, while the persisted aggregate run treats unsupported states conservatively. A passing build is never a visual parity verdict.

`completion` is a separate transparency summary: `fully_verified:false`, counts for `passed`, `failed`, `blocked`, `not_tested`, `stale` and `inconclusive`, plus bounded gaps. **Use `assess_release` with independent signed evidence for release decisions, not `assess`.**

### Existing native tool recovery

`pilah_evidence(operation="tool_recovery")` accepts `tool_family` (mcp/browser/filesystem/terminal/other), optional `error_hint` (<=400 chars; avoid secrets), `error_class` (invalid_arguments/context_lost/timeout/permission_denied/missing_file/edit_conflict/unknown) and `retry_count` (0–20). It returns deterministic **guidance only**, `automatic_execution:false`, `retry_same_input:false`, and never copies or stores the raw hint. Native state/schema refresh is required before a changed retry; permission denial requires user consent.

### Explicit checkpoint and resume

`pilah_evidence(operation="save_checkpoint")` uses `conversation_id`, `task_summary` (1–500 chars), up to eight bounded `completed`, `next_steps`, `decisions` and `pending_tests` notes (<=200 chars each). It rejects recognizable plaintext secret assignments and records the **source revision**, not a verified result. `model_recovery` returns source freshness, notes and a `verified:false` warning; changed source makes an older checkpoint stale. Nothing resumes or switches a model automatically. Checkpoint state is recorded in local SQLite.

### Native teamwork

`pilah_context(action="orchestration",task=...)` accepts user-declared tier, available native commands, workstreams, dependencies, milestones, long horizon, hard reasoning and `file_ownership` (`independent`/`shared`/`unknown`). Parallel modes require **independent ownership and low dependencies** plus confirmed command availability. PILAH never creates workers and always requires user approval.

## MCP resources

| URI | Meaning |
| --- | --- |
| `ui://pilah/app.html` | Interactive visual MCP App dashboard (SEP-1865 HTML UI for graph, impact, and verification) |
| `pilah://status` | Plugin version and mode flags with redacted counts and booleans only; MCP never returns home/data directories or workspace paths |
| `pilah://tokens/session` | Local session diagnostics; internal counters are not provider-verified token billing |
| `pilah://workspace/summary` | Active workspace static index and coverage |
| `pilah://side-questions` | Opt-in recorded side-question history |

## SQLite (`node:sqlite`, local)

| Table | Purpose |
| --- | --- |
| `meta` | SQLite schema version (v1, additive migrations) |
| `workspaces`, `revisions` | Canonical workspace identity, active source revision and historical snapshots |
| `files`, `nodes`, `edges` | Source path/hash/language/mtime and static graph |
| `evidence`, `runs` | Machine report hashes, scoped verdicts, run history |
| `incidents`, `hypotheses` | User-recorded failures, tested/unverified hypotheses and evidence links |
| `telemetry` | Estimated source/output token footprint, **not net savings** |
| `side_questions` | Explicit side-question metadata/history; opt-in transcript use |
| `artifact_versions` | Explicit versioned Markdown artifact content and diffs (local private storage) |
| `model_recovery_state` | Model failure **category**, sanitized metadata; no raw failure body |
| `recovery_checkpoints` | Explicit user-approved notes, decisions and pending tests bound to revision |
| `task_activity` | Bounded metadata-only native tool events linked to explicit task conversations; path, command and error values are hashed |

Privacy caveat: explicitly saved artifact versions and checkpoints **can contain content**. Do not store secrets in text notes or snapshot sensitive files. Historical metadata is bounded and not a provider usage API.

## Validation and trust levels

- **JUnit XML:** exact testcase elements and suite counters reconciled; missing/incomplete reports are inconclusive.
- **TAP:** assertion lines, optional plan and skipped/failing cases respected.
- **JSON machine reports:** the parser supports existing serialized report formats with explicit completion and individual testcase states. See [verification source](../src/verification.mjs) for the exact accepted identifiers.
- **Local reports:** hashed, source-revision-bound, scoped to named assertions. A filename, test name or self-asserted run is not process authentication.
- **Semantic/browser structural reviews:** local **unattested** observations, not an independent witness.
- **External release assessment:** pinned acceptance registry, evaluator Ed25519 signatures per required case, exact source revision, and separate signed reviewer approval tied to the exact `main` commit/version. See [acceptance scope](MAIN_VALIDATION_BACKLOG.md) and [publish gate](RELEASE_AUTHORIZATION.md).

## Runtime and bounds

- `node >=22.13.0` and built-in `node:sqlite`, with no third-party runtime package dependencies. Node 26.11+ uses `sqlite.Database`; Node 22 uses the compatible `sqlite.DatabaseSync` fallback. Cross-platform Node 22/24/26.13.1 tests and NVM launcher notes are documented in [Compatibility](COMPATIBILITY.md).
- Local JSON-RPC messages are bounded; tool responses larger than **64 KiB** are rejected, not silently truncated into a false complete verdict. Reduce requested scope.
- Workspace authorization, protected roots, symlink checks and explicit revocation take precedence over convenience. `SessionStart`, `PreInvocation` and `PostInvocation` record bounded session metadata; Always-On may inject a compact policy at session start and high-confidence Skill guidance before an invocation. `PostToolUse` records only supported bounded activity/evidence metadata. Hooks do not grant workspace access or automatically call MCP tools.
- No third-party browser, runtime model API, prompt content upload or remote PILAH telemetry.

For actual error behavior and constraints, consult the executable [MCP server](../src/mcp.mjs), [verification](../src/verification.mjs), [acceptance matrix](../src/acceptance-matrix.mjs), [model recovery](../src/model-recovery.mjs), and [native recovery](../src/native-tool-recovery.mjs).

## Compact output and prompt-budget contract (issue #44)

New installations default to `On-Demand` (**no automatic PILAH calls or SessionStart injection**) and `Compact` (**bounded result payloads**). `node scripts/pilah.mjs compact off` explicitly restores fuller responses and persists until changed. Existing explicit user settings have precedence.

In Compact, `pilah_context(action="skeleton")` limits previews to 4,800 characters total, 1,600 per file, and six previewed files out of up to 20 requested. Requested-but-omitted paths are returned with `skipped:true` and reason `compact_file_budget`; partial previews carry `truncated:true`, and summary counters disclose omissions. `action="query"` caps static relation rows at 12 and sets `relations_truncated:true` plus `relations_before_compaction` when necessary. This count refers to the query response *before compaction*, not total possible project edges. Impact `summary:true` retains its existing risk/uncertainty/coverage semantics.

Only local payload bytes/characters and heuristic estimates are measurable by these APIs; neither the skill nor the `pilah tokens` CLI can prove provider billing or net token savings. Tool outputs that are truncated must not be presented as complete analysis. See [token efficiency](TOKEN_EFFICIENCY.md).

## Read-only project instruction audit

`pilah_context(action="instructions")` inventories a bounded set of known
project instruction files: root `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`,
common editor/agent rule files, selected `.github` / `.cursor` / `.claude`
rule directories, and direct-child `AGENTS.md` files. It returns per-file
SHA-256 fingerprints, a separate `instruction_revision`, Git worktree state,
separate `instruction_coverage`, exact duplicate directive candidates, and narrowly matched positive/negative
polarity conflicts. Each file also reports its line count (a terminal newline does not create an extra line), bytes, approximate token
count (bytes divided by four; a heuristic, not a provider tokenizer), explicit
instruction tier, declaration source, and warning codes. The aggregate
`instruction_tiers` summary groups files, lines, bytes, and approximate tokens
by `always_on`, `task_specific`, `reference`, and `unclassified`.

A tier is recognized only from an explicit YAML frontmatter declaration such
as `pilah_tier: always_on`, `pilah_tier: task_specific`, or
`pilah_tier: reference`. A filename or directory alone never proves that the
host loads a file in a particular way; absent declarations remain
`unclassified`. Files above 40 lines receive a tier-aware warning. This is a
warning only: PILAH does not truncate, rewrite, or persist instruction files.

The `instructions` action is read-only and non-persistent. It never edits, merges, deletes or
copies project instructions. Limits are 32 files, 64 KiB per file, 512 KiB
total, and 400 analyzed directives. Possible conflicts are deterministic
text-pattern candidates, not semantic policy verdicts. `clean` means no
supported signal was detected, not that the instruction set is complete or
correct. No source-code revision or verification claim is inferred from the
instruction fingerprint.

## Bounded batch symbol query

`pilah_context(action="batch_query")` accepts 1–6 distinct, non-empty `queries`
(up to 160 characters each) and one shared `limit`. It resolves each term
against the existing static symbol/file graph in one MCP call, deduplicates
nodes and relations, and returns per-query node/relation keys plus aggregate
results. The per-query node cap is 8 (4 in Compact); aggregate caps are 24
nodes / 48 relations (16 / 24 in Compact). Relation candidates are capped at
12 per query (6 in Compact). Any clipping is disclosed in the result.

This is a transport/context-efficiency improvement, not a semantic index:
matches are based on names and paths, not compiler-resolved references.
Candidate counts are bounded observations, not total project match counts.
Use ordinary `query` when one precise lookup is sufficient; do not batch
unrelated terms merely because the operation exists. The operation `batch_query` runs a
fresh integrity sync and reports the same source revision for the batch.

## Adaptive RCA / 5 Whys contract (issue #48)

The **existing** `pilah_evidence` tool now supports `assess_hypothesis`; there is **no fifth public MCP tool**. `record_incident`, `add_hypothesis` and `assess_hypothesis` require **explicit `persist_rca:true`** to store bounded private RCA text. A call to `record_incident` always yields `state:"investigating"`, even with valid evidence IDs; historical `evidence-linked` rows are displayed as *unverified*. The legacy `root_cause` field is **candidate cause text**, never a confirmed claim.

`add_hypothesis` requires `incident_id`, `hypothesis`, `experiment`, `predicted_observation`, `disconfirming_test`, and an exact `expected_criterion_id`. Optional `parent_hypothesis_id` branches a Why chain up to depth 8; optional `plan_id` must match the hypothesis criterion in a fresh, hashed acceptance plan. New hypotheses start `untested`.

`assess_hypothesis` requires `hypothesis_id`, `experiment_outcome` (`supports`, `refutes`, `inconclusive`), `observation`, optional `evidence_ids`, and `persist_rca:true`. For supported/refuted outcomes, every linked evidence record must match the current source revision/workspace and intact artifact hash, a **passing exact named unit/integration assertion**, and the hypothesis criterion. This results only in `locally_supported`, `refuted`, or `inconclusive`; **never independently proven root cause**. Source edits mark outcomes stale, even in Compact.

`hypotheses` can filter by `incident_id`, returning parent/depth, recorded outcome, current freshness and a mandatory causal-proof warning. `incidents` includes candidate cause and `root_cause_verified:false`. Optional recurrence hints contain only prior same-signature incident **IDs**, not a claim that the previous cause applies. Incident/hypothesis notes are retained locally; sanitizers reject common plaintext credential assignments as a heuristic. See [security model](SECURITY.md).

**Risk-guidance contract:** `proposeRiskTests` returns `suggested_test_ids` and `suggested_total`; its legacy `required_test_ids` is now empty because a heuristic cannot impose mandatory acceptance. Compact limits displayed suggestions to 3 while retaining all matched domain/omission counts. Only criteria explicitly added to the user's acceptance plan are mandatory.

### RCA privacy cleanup and Compact evidence freshness

`pilah_evidence(operation="delete_incident")` requires an authorized workspace, existing `incident_id`, `persist_rca:true` and `confirm_deletion:true`. It atomically deletes only the selected incident and its linked hypotheses; existing independent machine evidence and acceptance plans are **not removed**. This is logical deletion, not secure erasure of SQLite WAL/backups. In Compact, `incidents` and `hypotheses` lists show max 8 entries and report `total` / `more_available`, retaining causal-proof warnings. The `hypotheses` read path re-checks source revisions and stored named-test evidence hashes; a previously locally-supported cause becomes **stale** if the linked report was modified or removed.

**RCA experiment audit trail:** `rca_experiments` is an append-only SQLite table for hypothesis outcomes with source revisions, criterion, observation and linked evidence IDs. A hypothesis keeps its current status and returns `recent_experiments` (max 3), `experiments_total` and `more_experiments_available`; older records are not overwritten by newer interpretations. Explicit `delete_incident` also deletes that incident's experiment history, not unrelated evidence.

## P0 native provenance and parser constraints (issue #50–#53)

The native `PostToolUse` hook accepts current `write_file`/`edit_file` operations as well as older file-edit tool names, and normalizes supported `toolCall.args`, `toolArgs`, `toolInput` and `arguments` shapes. It recognizes only **direct, unmasked test commands** when recording success provenance. A shell command merely mentioning a test name, chained test with `|| true`, or `echo "npm test"` cannot re-attest an old passing report. Unknown or suspicious attempts clear positive local provenance; explicit numeric zero exit remains required. This is not cryptographic proof of native execution.

JUnit parsing refuses commented-out testcases, unsupported DTDs, incomplete structure and spurious failure tags inside system logs/CDATA; both single- and double-quoted attributes are accepted. TAP requires exactly one valid numeric `1..N` plan, in-order assertions, and treats `Bail out!` as failed and TODO/SKIP assertions as non-passing. Unsupported reports return inconclusive, never silently passed. This is a **conservative parser**, not a complete XML/TAP specification implementation; external signed acceptance is separate.

The CLI `tokens` absolute workspace argument and `artifacts snapshot|list|diff|show` now use explicit `fs`/`path` imports and a bounded symlink-safe `active-session.json` reader. Cross-platform artifact root falls back to `getHomeDir()`. These local test/CLI fixes have no effect on the independent release gate #15.


## Reliability and privacy contract (historical implementation notes)

- Four public MCP tools remain. `pilah_evidence` includes opt-in Adaptive 5 Whys RCA operations; local hypotheses remain non-causal suggestions unless supported by exact source-bound machine assertions.
- `pilah://status` returns redacted workspace **counts** and booleans only, not host paths or per-project names. `resources/read` errors sanitize authorization failures.
- `hooks.json` recognizes native `write_file`, `edit_file`, `write_to_file`, `replace_file_content`, `multi_replace_file_content` tool events; native test evidence rejects indirect or spoofed commands.
- `tools/list` enforces the 6,200-byte serialized contract budget with at least 300 bytes of headroom; the P1 regression gate is <=5,900 bytes. The public `pilah_verify` and `pilah_evidence` projections omit repetitive string `maxLength` and nested field-description hints; the standard `pilah_context` and `pilah_impact` schemas retain constraints so the opt-in minimal profile remains smaller. The `audit` input is advertised as a compact object envelope to preserve the four-tool payload budget; full field, enum, credential, path, count and cross-record validation remains server-side. `schemas/mcp-tools.json` is generated from the advertised projection. Removed unused `pilah_context.conversation_id`, `pilah_context.transcript_path`, and `pilah_evidence.version_number`; deprecated `allow_stale` never permits PASS.
- Syntax validation recursively covers all source and script `.mjs` files on all CI/runtime-publish gates. `pilah doctor` advises about shell-managed Node version manager paths without executing a shell or changing user configuration.

See [security](SECURITY.md), [compatibility](COMPATIBILITY.md), and release gate #15. PILAH source v1.3.1 is **not** independently certified or authorized for package publication; these safety controls remain part of the maintained contract.

## File safety and workspace origin

Evidence list/freshness rehashes are bounded to 4 MiB per report. The release manifest is parsed and hashed from one bounded pinned read; independent acceptance registry and trusted keys reject group/world-writable files, symlinks and malformed JSON with sanitized diagnostics. Local side-question records are restricted to their owning workspace. Recursive workspace-file expansion has a visited set and depth bound; IDE SQLite trust-state reads have size/type limits. Relative snapshots are anchored to the approved project root; Antigravity brain artifacts require matching active conversation scope. See [security](SECURITY.md) and [compatibility](COMPATIBILITY.md). These are local safety gates, not proof of external software acceptance.

### Revision-bound impact pagination

By default, `pilah_impact` returns the first 25 affected items and the first 10 related test candidates. The counts `affected_total` and `related_tests_total` refer to all discovered static candidates (subject to graph traversal limits). The `pagination.affected.next_cursor` and `pagination.related_tests.next_cursor` fields tell the caller whether more entries remain; null means no next page.

Use a follow-up `pilah_impact` with the **same workspace, changed paths, and depth**, `summary:false`, and the desired `cursor` copied from the corresponding `pagination.*.next_cursor`. The opaque cursor includes a source revision, a query-scope fingerprint and a bounded page offset. It contains no project path or source text. Mismatched scope, stale revisions or malformed cursors are rejected. Fixed 25/10 page sizes and a 350-item offset cap prevent unbounded responses. A `summary:true` request remains a separate one-shot triage response and cannot use a cursor.

Paging retrieves more **static results**, not more runtime proof. `coverage.analysis_complete:false` and relevant uncertainty must remain visible; the returned graph may still have index or traversal limitations. Avoid extra MCP calls when the default page is already sufficient.


### Incremental task context (Phase 2, validated in CI run #679)

- `task_context_capture`: requires task `id`, expected version `v1`, and 1–12 relative `paths`. It performs a full integrity sync, then stores SHA-256 fingerprints for the selected files and their indexed direct imports. Capture appends a new task checkpoint and increments the task version.
- `task_context_restore`: requires task `id`. It hashes only the latest retained context snapshot's files and returns `unchanged`, `changed`, and `unavailable` paths plus `reread_paths`. It can reuse a prior context snapshot even if newer progress-only checkpoints exist.

Capture is limited to 24 files, 512 KiB per file and 2 MiB total. Symlinks, ignored/sensitive paths, binary files and oversized files are rejected. Only hashes, relative paths, roles and file metadata are persisted; source contents and transcripts are never stored.

**Freshness boundary:** `captured_files_unchanged` means only the captured file set still matches its stored fingerprints. It is not a workspace-wide or runtime dependency proof. Dynamic imports, framework dispatch, generated code, environment/configuration dependencies not in the captured set, and external services may require additional explicit paths. PILAH reports `reread_paths`; the agent remains responsible for reading those files.
