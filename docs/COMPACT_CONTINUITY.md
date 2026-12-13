# Compact Continuity & Session Memory

This document specifies PILAH's **Compact Continuity** engine (`src/compact-continuity.mjs`), which preserves critical task goals, confirmed decisions, active file paths, and pending test criteria across `/compact` context resets and session restarts.

---

## 1. Technical Boundary & Host Limitations

Google Antigravity performs `/compact` internally within the host CLI runtime. Source inspection of Antigravity's hook specification confirms that `hooks.json` supports `SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, and `Stop` — the host **does not expose a `PreCompact` lifecycle hook**.

Because of this boundary:
- PILAH cannot synchronously intercept the exact instant `/compact` executes inside the host runtime.
- PILAH explicitly reports this constraint in `native_compact_limitation` on every generated package.
- Continuity is guaranteed reliably through:
  1. **Continuous SQLite Checkpoints:** Key milestones, decisions, pending work, and verification verdicts are recorded in SQLite via `pilah_evidence` checkpoints as work progresses.
  2. **Multi-Tier Priority Packaging & Live Verification:** Generating `pilah_context(action="compact_continuity")` invokes `buildCompactContinuityPackage(...)` and automatically verifies file existence and git `HEAD` drift via `verifyPostCompactState(...)` (returned as `post_compact_verification`), while falling back to `task_context_files` when no explicit `files` list is supplied.
  3. **`PreInvocation` Resume Injection:** Automatically re-supplies linked active task context on resumed sessions.

---

## 2. Multi-Tier Priority Packaging

`buildCompactContinuityPackage(store, workspaceId, { taskId, maxTokens = 1200, blockingErrors, activeFiles, safetyConstraints })` organizes task memory into prioritized tiers so vital constraints are never dropped under tight budgets:

| Tier | Contents | Behavior Under Tight Token Budget |
| :--- | :--- | :--- |
| **Critical** | `goal`, `phase`, `status`, `source_revision`, `next_action`, `safety_constraints` (max 8), `confirmed_decisions` (max 8), `active_files` (max 15), `blocking_errors` (max 6) | Always emitted first (`GOAL`, `STATE`, `NEXT`, `CONSTRAINTS`, `BLOCKERS`, `DECISIONS`, `ACTIVE_FILES`). Passed through `compressContextText()` (`level: 'standard'`, `maxChars: maxTokens * 4`). |
| **Important** | `completed` steps (max 10), `pending` steps (max 10), `acceptance_criteria` (max 8), `verification_verdict`, `progress_log` | Included if adding the `DONE`/`PENDING`/`CRITERIA`/`VERIFY` block fits within `maxTokens`; otherwise omitted safely with `dropped_important_for_budget: true`. |

### Measured Compact Continuity Savings
In executable benchmarks (`benchmarks/optimization-suite.mjs`), serializing a rich tracked task state (1,928 raw baseline tokens) into a rendered continuity package produces an **86-token** payload — a **95.6% token reduction** while keeping 100% of critical goals, decisions, files, and next actions intact.

---

## 3. Post-Compact State Verification (`verifyPostCompactState`)

After compaction or session resumption, stale memory can mislead agents into referencing deleted files or outdated commits. `verifyPostCompactState(continuityPkg, workspaceRoot)` validates recovered state deterministically against the live workspace:

1. **Path-Safe File Verification:** Checks every path in `critical.active_files` with canonical `path.resolve` boundary containment against `workspaceRoot`, classifying files into `verified_files` and `missing_files`.
2. **Git HEAD Revision Verification:** Executes `git rev-parse --short HEAD` locally inside `workspaceRoot` and compares prefix consistency with `critical.source_revision`, flagging external commits via `revision_changed`.
3. **Verdict Computation:** `verified` is `true` only when `missing_files.length === 0 && !revisionChanged`.

### Returned Verification Shape
```json
{
  "verified": true,
  "verified_files": ["src/output-filter.mjs", "src/context-compressor.mjs"],
  "missing_files": [],
  "expected_revision": "89d3f12",
  "current_revision": "89d3f12",
  "revision_changed": false
}
```

---

## 4. MCP & CLI Usage

### Generate Continuity Package via MCP
```json
{
  "workspace": "/path/to/project",
  "action": "compact_continuity",
  "budget_tokens": 1200
}
```

### Related CLI Controls
```bash
# Toggle PILAH Compact output/preview mode (on|off|toggle|status)
pilah compact status

# Check persisted task status via pilah_evidence or inspect current runtime state
pilah status --json
```
