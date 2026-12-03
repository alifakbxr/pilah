# PILAH Task Continuity — Phase 2 Incremental Context Recovery

**Status:** Implemented and validated on `main`; CI run #679 passed on Linux, macOS and Windows with Node 24.  
**Scope:** Explicit bounded context capture, direct-import dependency capture, selective file revalidation, and invalidation reporting.

## Design

Phase 2 stores content fingerprints, not source contents or transcripts. A task context snapshot is attached to a versioned task checkpoint and scoped to one authorized workspace.

### Operations

| Operation | Purpose |
| --- | --- |
| `task_context_capture` | Capture explicitly selected files and their indexed direct imports. |
| `task_context_restore` | Re-read only files in the latest captured snapshot and report which remain reusable. |

Both operations reuse the existing `pilah_evidence` MCP tool. No fifth tool or implicit session inference is introduced.

### Capture contract

- Caller supplies an explicit task ID, expected task version, and 1–12 relative file paths.
- Capture performs a full integrity sync first, so direct-import relationships are taken from a current index. Indexed file fingerprints are compared again during capture; if a file changes between indexing and fingerprinting, the operation aborts and asks the caller to retry.
- Selected files and up to 24 total context files are fingerprinted; direct static imports are included when present in the graph. Responses report dependency truncation and selected files that were not represented in the static index.
- Each file is limited to 512 KiB and the complete snapshot to 2 MiB.
- Paths pass workspace-safe path checks; symlinks, ignored/sensitive paths, binary files, and oversized files are rejected.
- A new versioned checkpoint and all context fingerprints are committed atomically.
- Only SHA-256 fingerprints, file metadata, relative paths and roles are persisted. No file contents are copied into task memory.

### Restore contract

- Restore does not trigger a full workspace scan and selects the newest checkpoint that actually has a context snapshot, even if later progress-only checkpoints have been appended.
- It reads only files in the latest context snapshot, re-hashes their bytes, and returns unchanged, changed, or unavailable paths.
- A changed selected file or dependency is marked for reread; unrelated workspace changes do not invalidate the captured set.
- The response explicitly distinguishes captured-file integrity from workspace-wide freshness. It is not a proof that all runtime or dynamic dependencies were captured.
- The current workspace revision is metadata from the last index; a revision difference is reported separately from per-file invalidation.
- The result never claims task completion or independent correctness.

## Persistence

`task_context_files` is additive SQLite DDL with a composite foreign key to `task_checkpoints`. Deleting old checkpoints, tasks, or a workspace cascades context fingerprint rows. Existing recovery checkpoint tables and schema version remain unchanged.

## Validation

- Unit coverage: selected file + direct import capture, unchanged restore, unrelated file addition, changed dependency invalidation.
- MCP stdio coverage: capture and restore through the real JSON-RPC process.
- [x] CI passed on Linux, macOS and Windows with Node 24 (run #679); all 443 tests completed with zero failures (Windows had one skipped test). Syntax, benchmark, schema/release contract and package dry-run steps passed.
- Installed Antigravity host validation and real-world quota/token benchmarks remain separate release gates.

## Limitations

- Only statically indexed direct imports are included; dynamic imports, runtime-loaded modules, framework dispatch, environment variables, generated code and external services may not appear in the graph.
- Restore hashes captured files, not the entire workspace.
- Capture is explicit; the agent must decide which files matter.
- The caller must reread returned `reread_paths`; PILAH does not automatically inject file contents into Antigravity's model context.


## Validation outcome

GitHub Actions run [#679](https://github.com/alifakbxr/pilah/actions/runs/47017843834) completed successfully on all three operating systems with Node 24. Linux and macOS each reported 443 passed, 0 failed. Windows reported 442 passed, 0 failed, 1 skipped. The real MCP stdio context-capture test, selective invalidation test, migration-preservation test, workspace cascade test and independent-connection concurrency test all passed.
