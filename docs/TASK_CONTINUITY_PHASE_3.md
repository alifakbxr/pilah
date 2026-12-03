# PILAH Task Continuity — Phase 3 Activity-Based Loop Detection

**Status:** Implemented and validated on `main` (CI run #47021223985).  
**Scope:** Observe bounded native tool metadata for explicitly linked task conversations and expose on-demand repeated-work signals.

## Design

Phase 3 adds evidence-based signals without trying to infer the full internal state of an AI agent. It does not count arbitrary MCP calls, inspect model reasoning, or assume that every repeated action is waste.

### Host observation

The existing `PostToolUse` hook observes a narrow allowlist of native file read/write and terminal tools. Events are recorded only when the current conversation is explicitly linked to a task in the same authorized workspace.

Persisted fields are limited to task/workspace/conversation IDs, event kind, bounded tool name, SHA-256 target fingerprint, outcome, optional error fingerprint and timestamp. Raw file paths, terminal commands, error text, source contents and transcripts are not stored. Unsafe/out-of-workspace paths and unsupported tool events are ignored. Retention is capped at 200 events per task.

### Analysis operation

`pilah_evidence(operation="task_loop_check")` requires explicit task `id` and analyzes a fixed, bounded 30-minute window. It compares retained events after the latest task checkpoint and may report:

| Signal | Trigger | Suggested response |
| --- | --- | --- |
| `repeated_file_read` | Same file fingerprint read at least 3 times | Reuse current findings; reread only after relevant change |
| `repeated_file_edits` | Same file edited at least 4 times | Checkpoint verified progress before another edit cycle |
| `repeated_failing_command` | Same command observed at least 3 times, with at least 2 failures | Inspect latest error and change the recovery approach |
| `repeated_error` | Same error fingerprint observed at least 3 times | Stop blind retries and refresh state |
| `high_activity_without_checkpoint` | At least 12 supported events without another finding | Save progress if meaningful work has completed |

Signals are advisory and returned on demand. No automatic interruption, retry, model switch, worker lifecycle action or task reassignment occurs.

## Validation requirements

- Repeated reads produce a signal only for an explicitly linked task.
- Repeated error fingerprints produce a signal without persisting the error body.
- Raw command text and file paths are not present in persisted event rows.
- Events from unlinked conversations are not attributed to a task.
- Activity retention is bounded and task/workspace deletion cascades.
- Loop analysis is read-only and does not trigger a full workspace scan.
- MCP stdio coverage validates the public operation and schema.
- A process-level PostToolUse test emits three native file-read events, then confirms the public MCP loop check reports the repeated-read signal and that persisted rows contain no raw path.
- CI run #47021223985 passed all jobs on Ubuntu, macOS and Windows with Node 24: 446/446 tests on Ubuntu and macOS; 445 passed, 1 skipped, 0 failed on Windows. Syntax, Skill routing benchmark, schema/release-contract checks and package dry-run also passed.

## Limitations

- Host event schemas and tool names vary; only the allowlist and supported path/command fields are observed.
- The hook sees post-tool events, not every internal model action, prompt, thought, token or agent scheduling decision. File fingerprints normalize OS path separators (and Windows path case); command fingerprints normalize whitespace before hashing.
- Repeated reads or edits may be legitimate. Signals are not proof of inefficiency.
- Command/error fingerprints are correlation hints, not semantic equivalence.
- No provider billing or quota savings are inferred.
- The agent or user decides whether to checkpoint, reread, change strategy or stop.

