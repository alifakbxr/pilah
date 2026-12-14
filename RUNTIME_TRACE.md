# PILAH Runtime Trace & Execution Paths

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Scope:** Runtime lifecycle analysis, hook execution graphs, active vs dormant code paths.

---

## 1. Complete Hook Lifecycle Execution Trace

PILAH hooks interface with Google Antigravity via `hooks.json`. Below is the complete trace of every event, what is read, what runs locally, and what reaches the model.

```
+---------------------------------------------------------------------------------------------------+
| EVENT: SessionStart                                                                               |
| Trigger: New Antigravity conversation or CLI invocation starts                                   |
| Handler: scripts/session-hook.mjs -> src/hook-session.mjs (handleSessionHookEvent)               |
+---------------------------------------------------------------------------------------------------+
  1. Input: Reads JSON payload from stdin (timeout: 5s, maxBytes: 256KB).
  2. Telemetry: recordHookObservation() logs event timestamp and metadata in SQLite.
  3. Status: writeRuntimeStatus() writes { state: "Enabled", activity: "Session initialized" }.
  4. Mode Check: Reads getPilahMode().
     - If mode !== "always-on" -> returns {} (Zero prompt overhead).
     - If mode === "always-on" -> returns:
       { "injectSteps": [{ "systemMessage": { "systemMessage": ALWAYS_ON_POLICY } }] }
  5. Model Impact: +312 characters (~78 tokens) added to the system prompt.
  6. Measured Latency: 51.9 ms.

+---------------------------------------------------------------------------------------------------+
| EVENT: PreInvocation                                                                             |
| Trigger: Before every LLM inference call (including initial prompt and multi-turn continuations)  |
| Handler: scripts/pre-invocation-hook.mjs -> src/skill-guidance.mjs (recommendSkillGuidance)      |
+---------------------------------------------------------------------------------------------------+
  1. Input: Reads JSON payload with lastUserInput, conversationId, workspacePaths.
  2. Fast-Path Filter: Checks isTrivialPromptFastPath(lastUserInput).
     - If <= 7 words without technical keywords -> returns {} (status: trivial_fast_path).
  3. Workspace Authorization: Validates candidate directories against loadAntigravityWorkspaces().
     - If unauthorized -> returns {} (status: workspace_unavailable).
  4. Cross-File Keyword Detection:
     - If matching CROSS_FILE_IMPACT_RE ("importers", "blast radius", etc.):
       Checks SQLite deduplication fingerprint: sha256("crossfile|impact").
       If not previously shown: injects scoped hint (275 characters, ~69 tokens).
     - If matching MULTI_MODULE_TRACE_RE ("trace how", "across files", etc.):
       Checks SQLite deduplication fingerprint: sha256("crossfile|trace").
       If not previously shown: injects scoped hint.
  5. Capability Routing: Runs routeCapabilities() against discovered local/plugin skills.
     - If high confidence match found and not previously shown: injects matched guide hints.
  6. Measured Latency: 43.6 ms (cached) to 60.8 ms (cold).

+---------------------------------------------------------------------------------------------------+
| EVENT: PreToolUse                                                                                 |
| Trigger: Before agent executes any tool (e.g., run_command)                                       |
| Handler: scripts/hook.mjs (handleHookEvent -> maybeBuildAutoFilterOverwrite)                      |
+---------------------------------------------------------------------------------------------------+
  1. Input: Tool payload containing toolCall.name and toolCall.args.
  2. Pre-Test Audit: recordPreTestRun() records test execution context.
  3. AutoFilter Gate:
     - Checks: process.platform !== 'win32' && getAutoFilterMode() && getCompactMode()
     - IF getAutoFilterMode() === false (DEFAULT):
       Returns: { decision: "allow" } (Zero command alteration, raw output passes through).
     - IF getAutoFilterMode() === true (OPT-IN):
       Checks command against noisy patterns (git status, git diff, npm test, pytest, cargo test, etc.).
       If safe & noisy, rewrites command:
       (set -o pipefail; <command> 2>&1 | node <pilah.mjs> filter --kind auto --command "<cmd>" --tee)
       Returns: { decision: "allow", overwrite: { CommandLine: "<wrapped>" } }
  4. Measured Latency: 68.3 ms.

+---------------------------------------------------------------------------------------------------+
| EVENT: PostToolUse                                                                                |
| Trigger: After agent finishes executing a tool                                                    |
| Handler: scripts/file-hook.mjs, scripts/skill-usage-hook.mjs, scripts/hook.mjs                    |
+---------------------------------------------------------------------------------------------------+
  1. Input: Tool execution result, output, exit code, and arguments.
  2. file-hook: Observes read/write events, checks artifact paths, updates task activity in SQLite.
  3. skill-usage-hook: If tool was read_file on a skill document, updates usage telemetry.
  4. hook (run_command): If command was a test, snapshots test exit status and source hashes.
  5. Measured Latency: 58.0 ms.

+---------------------------------------------------------------------------------------------------+
| EVENT: PostInvocation & Stop                                                                      |
| Trigger: Model finishes generation or session terminates                                          |
| Handler: scripts/session-hook.mjs                                                                 |
+---------------------------------------------------------------------------------------------------+
  1. Updates runtime status file to "Executing", "Completed", or "Idle".
  2. Cleans up stale in-memory buffers.
  3. Measured Latency: 51.4 ms.
```

---

## 2. Active vs Dormant Code Path Matrix

| Module / Function | Entry Point | Operational Status | Reality / Behavior |
| :--- | :--- | :--- | :--- |
| `src/output-filter.mjs` (`filterToolOutput`) | `scripts/hook.mjs` via `PreToolUse` | **DORMANT BY DEFAULT** | Fully functional when invoked (saves 70–83%), but dormant because `auto_filter` defaults to `false`. |
| `src/hook-session.mjs` (`handleSessionHookEvent`) | `SessionStart` | **ACTIVE** | Executes on every session. Injects 312 characters of policy when in `always-on` mode. |
| `src/skill-guidance.mjs` (`recommendSkillGuidance`) | `PreInvocation` | **ACTIVE** | Evaluates prompt on every turn. Injects hints for cross-file queries; deduplicates via SQLite. |
| `src/storage.mjs` (`Store`) | Multiple hooks | **ACTIVE** | Reads and writes SQLite database (`pilah.sqlite`) via `node:sqlite`. Safe and isolated. |
| `src/scanner.mjs` (`scanProject`) | MCP Tool / CLI | **ACTIVE ON-DEMAND** | AST scanner for JS, TS, Python, Go. Only runs when `pilah_context` or `pilah_impact` is called. |
| `src/graph.mjs` (`DependencyGraph`) | MCP Tool / CLI | **ACTIVE ON-DEMAND** | Builds directed graph of imports/importers. Fast (<15ms for ~250 files). Zero background CPU. |
| `src/integrity-verifier.mjs` | MCP Tool / CLI | **ACTIVE ON-DEMAND** | Validates source fingerprints against test report digests. Only runs during `pilah_verify`. |
| `src/context-compressor.mjs` | CLI (`skeleton`, `distill`) | **LOCAL ONLY** | Distills function bodies and removes comments. Rarely invoked by agent unless prompted. |
| `src/compact-continuity.mjs` | Core engine | **ACTIVE IN ADVANCED MCP** | Compacts context slices for large handoffs. |
| `src/dashboard-model.mjs` | MCP App / Webview | **UI ONLY** | Renders HTML diagnostics for human user. Consumes zero LLM tokens. |
