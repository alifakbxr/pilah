# PILAH Task Continuity — Phase 1 Implementation

**Status:** Initial durable task-state implementation on `main`  
**Scope:** Explicit task identity, versioned checkpoints, explicit conversation handoff  
**Not included:** Incremental file-context recovery, automatic lifecycle detection, loop detection, or Antigravity subagent orchestration.

## Implemented operations

The public MCP surface remains four tools. Four bounded operations were added to `pilah_evidence`:

| Operation | Purpose |
| --- | --- |
| `task_start` | Create a workspace-scoped task and optional owner conversation link |
| `task_checkpoint` | Append a checkpoint with optimistic version control |
| `task_status` | Retrieve a task by explicit ID or explicitly linked conversation |
| `task_handoff` | Explicitly link a receiving conversation to an existing task |

To keep the MCP prompt schema within the existing byte budget, these operations reuse existing bounded input fields:

- `id`: task ID for status, checkpoint and handoff.
- `task_summary`: task goal for task start.
- `criteria`: up to 12 acceptance notes at task start.
- `v1`: expected task version for checkpoint writes.
- `status`: phase or task status, depending on the operation.
- `next_steps[0]`: next action for a checkpoint.
- `conversation_id` and `parent_conversation_id`: explicit session linkage.

## Persistence and safety

- Task identity is a generated opaque ID, independent of conversation IDs.
- SQLite uses additive DDL; existing schema version and legacy checkpoint tables remain unchanged.
- Task state is workspace-scoped and protected by workspace authorization.
- Checkpoint writes run in an immediate transaction and reject stale expected versions. Omitted checkpoint arrays retain their prior values; an explicitly supplied empty array clears that field.
- Parent conversation linkage is accepted only if that parent is already explicitly linked to the same task.
- Goals, notes and next actions are bounded and screened for common credential patterns.
- Retention is capped at 50 tasks per workspace and 20 checkpoints per task.
- Workspace deletion cascades task, agent-link and checkpoint rows.
- No transcript body, prompt history or model reasoning is persisted.
- Task operations use stored revision metadata and do not force a full source scan. A source revision is a reference, not a claim of workspace-wide freshness.

## Current limitations

1. Task creation is explicit; automatic adaptive activation is not implemented.
2. Agent linkage is explicit; the plugin does not infer or control Antigravity subagent lifecycle.
3. Handoff links a conversation to a task but does not launch, wake or schedule an agent.
4. Task checkpoints do not yet store file-level content hashes or dependency provenance.
5. No incremental context invalidation or selective file revalidation exists yet.
6. Completion remains unverified; task status is an operational state, not proof that acceptance criteria passed.
7. No loop/repeated-work detector exists yet.
8. Cross-process and multi-agent concurrency need stress tests beyond the optimistic version conflict unit test.

## Validation gates

Before treating Phase 1 as complete:

- [ ] Follow-up CI passes on Linux, Windows and macOS with Node 24 (run #660 queued; baseline run #647 passed before the latest regression tests).
- [x] SQLite migration preservation test added; awaiting follow-up CI result.
- [x] Task start, checkpoint, status, explicit handoff and stale-write conflict regression tests added for unit + real MCP stdio; awaiting follow-up CI.
- [x] Workspace isolation and deletion cascade regression test added; awaiting follow-up CI.
- [x] Concurrent checkpoint writes across independent SQLite connections regression test added; awaiting follow-up CI.
- [x] MCP schema byte budget and generated-schema drift checks passed in baseline CI run #647; latest code does not change the MCP schema.

Phase 1 is an initial implementation, not a release authorization. Package version remains unchanged.


## Follow-up validation update

The follow-up patch adds a real MCP JSON-RPC/stdio task lifecycle test and makes checkpoint updates retain fields omitted by the caller (explicit empty arrays still clear them). Baseline CI run #647 was green on all three operating systems. Migration-preservation, workspace-isolation/cascade, and independent-connection concurrency regression tests have now been added. Follow-up CI run #672 exposed one documentation-contract omission (the Phase 2 operations were not listed in `docs/CONTRACTS.md`); the runtime test suite passed 442/443 tests. The contract has now been corrected. Phase 1 is not declared validated until a clean follow-up CI passes.


## Phase 2 handoff

Phase 2 is implemented separately in [Task Continuity Phase 2](TASK_CONTINUITY_PHASE_2.md). It adds bounded file-context snapshots and selective freshness checks without changing the four-tool MCP surface. Phase 1's CI validation remains a separate gate.
