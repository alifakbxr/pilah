# PILAH 1.5.0 — Baseline Architecture & Source Audit

**Date:** 2026-12-14  
**Target Repository:** https://github.com/alifakbxr/pilah  
**Active Branch:** `feat/v1.5.0-enhancements`  
**Commit SHA:** `85899c54f3c94825a091cc673d1177d0856e4690`  
**Base Commit (main):** `46b29a87680a828a144efca321519d374d159901` (Revert of v1.5.0 merge)  
**Node.js Engine Requirement:** `>=22.13.0` (Active runtime: `v26.13.1` with native `node:sqlite`)  

---

## 1. Executive Summary & Verification Matrix

PILAH is a zero-external-dependency context intelligence and agent assistance plugin for Google Antigravity. This baseline audit assesses the complete runtime state, code footprint, contract schemas, performance invariants, and lifecycle wiring on branch `feat/v1.5.0-enhancements`.

| Module Category | File Path | Status | Key Functionality & Wiring State |
|---|---|---|---|
| **Core Engine** | [src/engine.mjs](file:///home/alifakbxr/Documents/pilah/src/engine.mjs) | `VERIFIED` | Primary facade. Wires `ExtensionHost`, `verifyPostCompactState`, `deduplicateContextFragments`, `assessVisualQaReport`, `detectToolCallLoop`. |
| **MCP Interface** | [src/mcp.mjs](file:///home/alifakbxr/Documents/pilah/src/mcp.mjs) | `VERIFIED` | Dual-era stdio RPC server (`2026-07-28` + legacy `2024-10-07`..`2025-11-25`). 4 tools (`pilah_context`, `pilah_impact`, `pilah_verify`, `pilah_evidence`), 5,582 bytes schema. |
| **Tool Registry** | [src/tools.mjs](file:///home/alifakbxr/Documents/pilah/src/tools.mjs) | `VERIFIED` | Defines `TOOLS` array, parameter validators, and `sanitizeSchemaForHost`. Schema payload compact & strict. |
| **Orchestration** | [src/orchestration-advisor.mjs](file:///home/alifakbxr/Documents/pilah/src/orchestration-advisor.mjs) | `VERIFIED` | 5-tier task complexity router (`SIMPLE`, `STANDARD`, `COMPLEX`, `PARALLELIZABLE`, `HIGH_RISK`) and `estimateSubagentTax`. |
| **Output Filter** | [src/output-filter.mjs](file:///home/alifakbxr/Documents/pilah/src/output-filter.mjs) | `VERIFIED` | Command-aware reducers (`git log`, `git status`, test runners, search output) + Tee raw output store (`$PILAH_DATA_DIR/raw_output/`, POSIX `0o600`). |
| **Context Compressor**| [src/context-compressor.mjs](file:///home/alifakbxr/Documents/pilah/src/context-compressor.mjs)| `VERIFIED` | `compressContextText` (Layer A) with verbatim preservation of code blocks, commands, and security directives. |
| **Context Slices** | [src/context-slices.mjs](file:///home/alifakbxr/Documents/pilah/src/context-slices.mjs) | `VERIFIED` | Line-window file excerpts with AST-like signature preservation (`distillCodeSlice`). |
| **Compact Continuity**| [src/compact-continuity.mjs](file:///home/alifakbxr/Documents/pilah/src/compact-continuity.mjs)| `VERIFIED` | 3-tier state distillation for compact recovery + post-compact filesystem/git drift verification (`verifyPostCompactState`). |
| **Data Intelligence** | [src/data-intelligence.mjs](file:///home/alifakbxr/Documents/pilah/src/data-intelligence.mjs) | `VERIFIED` | Read-only provenance tracking, confidence decay scoring, and regex secret redaction. |
| **Efficiency Engine** | [src/efficiency-engine.mjs](file:///home/alifakbxr/Documents/pilah/src/efficiency-engine.mjs) | `VERIFIED` | Prompt cache tracking, repeated file read detection, `PreInvocation` cache advisories, and loop guard metrics. |
| **CLI Dispatcher** | [scripts/pilah.mjs](file:///home/alifakbxr/Documents/pilah/scripts/pilah.mjs) | `VERIFIED` | CLI router supporting `inspect`, `skeleton [--distill]`, `filter [--compress|--mask-history|--raw]`, `managed-agent`, `doctor`, `host-check`. |
| **Hook Handlers** | [scripts/hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/hook.mjs) | `VERIFIED` | Handles `PreToolUse` and `PostToolUse` for `run_command` with Tee output interception and command auto-filters. |
| **File Hooks** | [scripts/file-hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/file-hook.mjs) | `VERIFIED` | Handles `PostToolUse` for `read_file` and `write_file`, tracking file activity and artifact snapshots. |
| **Statusline** | [scripts/statusline.mjs](file:///home/alifakbxr/Documents/pilah/scripts/statusline.mjs) | `VERIFIED` | Native statusline renderer for Antigravity CLI (`statusLine.command`) reading `pilah-runtime-status.json`. |
| **Plugin Manifest** | [plugin.json](file:///home/alifakbxr/Documents/pilah/plugin.json) | `VERIFIED` | Antigravity plugin manifest v1.5.0 (`skills 1`, `rules 1`, `mcpServers 1`, `hooks 1`). Lolos `agy plugin validate --strict`. |

---

## 2. Source-Code Footprint & Test Suite Verification

### A. Repository Statistics
- **Core Modules (`src/`):** 55 files, ~12,400 lines of ESM JavaScript.
- **Scripts (`scripts/`):** 26 files, ~3,100 lines of ESM JavaScript.
- **Test Suite (`tests/` & `benchmarks/integrity/tests/`):** 32 test files, 629 assertions.
- **Offline Benchmark Suite (`benchmarks/`):** 12 deterministic developer workloads measuring Layer A–E optimization layers.
- **External Runtime Dependencies:** Zero (uses built-in `node:fs`, `node:path`, `node:crypto`, `node:child_process`, `node:sqlite`).

### B. Execution Verification Results
Running the full automated test suite on Node.js `v26.13.1`:
```text
> npm run check
✔ syntax check: 82 ESM files validated
✔ tests: 629 passed, 0 failed, 0 skipped (duration: 5.59s)

> npm run mcp:check
✔ dual-era stdio protocol matrix: 6/6 passed (2026-07-28, 2024-10-07, 2024-11-05, 2025-03-26, 2025-06-18, 2025-11-25)
✔ schema size: 5,582 bytes (target <= 6,200 bytes)

> node scripts/check-release.mjs
✔ checks passed: manifest-shape, mcp-transport, hooks-present, rules-present, schema-drift, documentation-presence

> agy plugin validate --strict .
✔ Validation passed (skills 1, rules 1, mcpServers 1, hooks 1)
```

---

## 3. Architecture & Lifecycle Audit

### A. Host Interception & Hook Wiring
PILAH registers hooks via [hooks.json](file:///home/alifakbxr/Documents/pilah/hooks.json):
1. **`SessionStart` & `PostInvocation`:** Involves [scripts/session-hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/session-hook.mjs) → [src/hook-session.mjs](file:///home/alifakbxr/Documents/pilah/src/hook-session.mjs). Initializes task session, records prompt metadata, and computes compact continuity hints.
2. **`PreInvocation`:** Involves [scripts/pre-invocation-hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/pre-invocation-hook.mjs) → [src/skill-guidance.mjs](file:///home/alifakbxr/Documents/pilah/src/skill-guidance.mjs). Injects Skill advisories (`injectSteps`) when user prompts trigger high-confidence skill matches.
3. **`PreToolUse` (matcher: `run_command`):** Involves [scripts/hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/hook.mjs) → [src/output-filter.mjs](file:///home/alifakbxr/Documents/pilah/src/output-filter.mjs). Automatically rewrites verbose commands (`git log`, `vitest`, `jest`, `tsc`, `eslint`, `ruff`) to append `--tee` output compression hints.
4. **`PostToolUse` (matcher: `read_file|write_file|run_command`):** Involves [scripts/file-hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/file-hook.mjs) and [scripts/hook.mjs](file:///home/alifakbxr/Documents/pilah/scripts/hook.mjs). Records tool execution events into SQLite `task_activity` and `hook_ledger`.

### B. Operational Limitations of Current Architecture
1. **Voluntary MCP Tool Invocations ("Native-First" Philosophy):** Under the current `SKILL.md` guidelines, simple tasks run 0 MCP calls. The agent must voluntarily decide to call `call_mcp_tool(pilah_pilah:pilah_context)`. If the agent ignores the skill or relies strictly on native file tools, PILAH MCP tools remain idle (`AVAILABLE_NOT_USED`).
2. **Hook Payload Limitations:** Antigravity `PreToolUse` hooks support `overwrite` (top-level argument modification) and `decision` (`allow`, `deny`, `ask`, `auto_approve`), but `PostToolUse` stdout cannot modify tool output already received by the host. PILAH achieves output filtering in `PreToolUse` by wrapping shell commands (e.g. pipe/tee) or providing CLI helpers (`pilah filter`).
3. **SQLite Initialization Guardrails:** SQLite database (`pilah.sqlite`) is lazy-created on authorized workspaces. On uninitialized workspaces, file hooks exit cleanly in `<2ms` without creating orphaned database files.

---

## 4. Security & Trust Model Baseline

1. **Workspace Authorization:** Enforced by `requireAuthorizedWorkspace(path)` in [src/security.mjs](file:///home/alifakbxr/Documents/pilah/src/security.mjs). Rejects unauthorized paths, directory traversal (`..`), and symlink escapes.
2. **Secret Redaction:** Enforced by `redact(text)` in [src/data-intelligence.mjs](file:///home/alifakbxr/Documents/pilah/src/data-intelligence.mjs) and [src/context-slices.mjs](file:///home/alifakbxr/Documents/pilah/src/context-slices.mjs). Strips API keys, OAuth tokens, private keys, and passwords before storing or returning context.
3. **Tee Output Isolation:** Tee raw output files stored under `$PILAH_DATA_DIR/raw_output/` with strict POSIX permissions `0o600` and path-traversal validation.
