# PILAH Architecture & System Design

PILAH is engineered as an offline, zero-dependency intelligence layer for Google Antigravity. It bridges native agent workflows with deterministic code graph analysis, output compression, and verification contracts.

---

## 1. Operating Philosophy: CLI-First, Native-First (MCP Optional)

PILAH's core runs locally without requiring any MCP server to be installed, connected, or enabled. Execution follows this priority order:

1. Native Antigravity lifecycle hooks (`SessionStart`, `PreInvocation`, `PostToolUse`, `PostInvocation`, `Stop`)
2. PILAH local CLI (single-call `pilah brief`, `pilah integrity`, `pilah quota`)
3. Local deterministic libraries (`src/scanner.mjs`, `src/graph.mjs`, `src/context-assembly.mjs`, `src/output-filter.mjs`)
4. Local SQLite database and incremental graph (`pilah.sqlite`)
5. Native Antigravity capabilities for reasoning and model execution
6. Optional MCP server (`src/mcp.mjs`) only when explicitly enabled

> **0 calls for clear tasks; prefer inline hooks or one local CLI brief (`pilah brief`) for cross-file risk; MCP optional. Maker implements; Checker reviews diff and evidence; owner accepts.**

```
               [ User Prompt ]
                      │
                      ▼
            ┌───────────────────┐
            │ Is scope obvious? │
            └───────────────────┘
               │             │
          YES  │             │ NO (cross-file / shared module)
               ▼             ▼
       ┌──────────────┐  ┌───────────────────────────────────┐
       │ Native Tools │  │ 1 scoped call: `pilah_impact`     │
       │ (read, edit) │  │ Returns direct importers & tests  │
       └──────────────┘  └───────────────────────────────────┘
               │             │
               └──────┬──────┘
                      ▼
               [ Implementation ]
                      │
                      ▼
            ┌───────────────────┐
            │ Tests run cleanly?│
            └───────────────────┘
                      │
                      ▼
       ┌───────────────────────────────┐
       │ `pilah_verify`                │
       │ Machine evidence verification │
       └───────────────────────────────┘
```

By preventing unnecessary tool round-trips, PILAH saves model context tokens while ensuring that high-risk changes are grounded in dependency evidence.

---

## 2. Core Components

### A. Incremental SQLite Code Graph (`src/storage.mjs`, `src/graph.mjs`, `src/scanner.mjs`)
- Stores AST-derived symbol nodes, import/export edges, and test relationships in a single file-backed SQLite database (`node:sqlite`).
- **`O(|changed|)` Incremental Indexing:** Modifying a single file parses only that file and patches SQLite in `< 15ms`, rather than rebuilding the full graph.
- **Exact Direct Importers:** Computes depth-1 consumers and dependent test files in a single pass.
- Preserves existing environment settings and local databases safely without destructive resets.

### B. Native Output Compressor (`src/output-filter.mjs`)
- Strips repetitive noise from large terminal outputs (`git status`, `git diff`, test runners, compiler logs) before passing them to the model context.
- **Fail-Safe Error Preservation:** Never drops failure lines, assertion errors, or stack traces.

### C. Hook Lifecycle Pipeline (`scripts/hook.mjs`, `src/hook-session.mjs`, `src/hook-status.mjs`)
- Intercepts Antigravity lifecycle events (`always-on` default on fresh installations; explicit legacy `on-demand` preserved):
  - `SessionStart`: Injects lightweight operational guidelines (under 350 characters).
  - `PreInvocation`: Normalizes the documented `lastUserInput` field (falling back to legacy `prompt`/`userInput` only when absent), classifies task complexity deterministically (`src/task-classifier.mjs`) without LLM calls or raw prompt persistence, builds a deduplicated fail-closed activation policy (`buildActivationPolicy` → `injectSteps` — advisory only; host/model owns tool execution), and updates runtime state.
  - `PostInvocation`: Transitions runtime status to `Waiting`.
  - `PreToolUse` / `PostToolUse`: Records bounded metadata-only ledger events and updates runtime status.
  - `Stop`: Marks task completion cleanly.
- Maintains session-isolated runtime state (`runtime-sessions/<sha256>.json` and `pilah-runtime-status.json`) with atomic writes and auto-stale demotion to `Degraded` after 5 minutes of inactivity.

### D. SEP-1865 Interactive MCP App Status UI (`src/mcp-status-app.mjs`, `src/mcp.mjs`)
- **Resource & Metadata:** Registered at `ui://pilah/status.html` (`mimeType: text/html;profile=mcp-app`, `_meta.ui.prefersBorder: false`), linked from `pilah_context` via `_meta.ui.resourceUri`.
- **Two Distinct Access Modes:**
  - Calling `resources/read` directly on `ui://pilah/status.html` returns the HTML document as a plain text resource.
  - Invoking a tool declaring `_meta.ui.resourceUri` (`pilah_context`) causes Antigravity App to load the resource inside an isolated interactive MCP App iframe and pass `structuredContent`.
- **Protocol & Interaction:** Performs the SEP-1865 JSON-RPC 2.0 handshake (`ui/initialize` → `ui/notifications/initialized`), answers `ping`, syncs host theme and `--*` CSS custom properties (`hostContext` & `ui/notifications/host-context-changed`), auto-resizes via `ResizeObserver` (`ui/notifications/size-changed`), handles `ui/notifications/tool-input` and `ui/notifications/tool-result`, and exposes an interactive **Refresh** button (`tools/call` → `pilah_context`) plus collapsible **Runtime details**.
- **Security Constraints:** Strict CSP (`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';`), zero external network/asset fetches, HTML escaping of all runtime values, `ev.source === window.parent` and `jsonrpc === '2.0'` message validation, `--*`-only CSS variable filtering, and `< 8 KiB` payload cap.
- **Host Fallbacks:** Antigravity CLI uses plain-text MCP output + `scripts/statusline.mjs`; Antigravity IDE uses plain-text MCP output + lifecycle hooks.

---

## 3. MCP Tools Specification

PILAH exposes 4 compact tools via stdio MCP:

### 1. `pilah_context`
Queries project symbols, file slices, instruction quality, orchestration advice, continuity packages, and token heuristics.
- **Actions:**
  - `inspect` (default): Return code graph coverage, ecosystems, and test file candidates.
  - `query`: Bounded symbol/relationship search across indexed files and edges.
  - `batch_query`: Hybrid search returning up to 6 symbol signature groups and indexed text matches.
  - `plan`: Retrieve PageRank-scored context files, symbol line windows, workflow complexity, and adaptive strategy.
  - `assemble`: Assemble a revision-cached, budget-bounded context packet (`src/context-assembly.mjs`) ordered by task, constraints, checkpoint, changed files, dependencies, and tests.
  - `slices`: Fetch up to 6 bounded, secret-redacted `path:start-end` excerpts (with duplicate fragment deduplication).
  - `skeleton`: Return comment-stripped code previews under compact character budgets.
  - `instructions`: Inventory project instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`), drift, and failure patterns.
  - `freshness`: Check latest verification run freshness against the current source revision.
  - `tokens`: Workspace source-token inventory and local session metadata diagnostics (no fabricated billing savings).
  - `orchestration`: 5-tier complexity classification and subagent spawn-tax recommendation (`single-agent`, `/swarm`, `/teamwork`, `/boost`, `@subagent`).
  - `compact_continuity`: Multi-tier continuity bundle for `/compact` boundaries paired with live disk/git verification (`post_compact_verification`).

### 2. `pilah_impact`
Calculates change blast radius before modifying shared modules.
- **Inputs:**
  - `changed` (array of file paths, required).
  - `depth` (1 to 4, default: 3).
  - `summary` (boolean): Returns immediate aggregate counts, risk rating, and test recommendations.
  - `cursor` (string): Deterministic pagination token for large result sets (25 affected / 10 tests per page).

### 3. `pilah_verify`
Evaluates machine-readable test evidence, advisory reviews, release manifests, browser/visual QA reports, and handoff packages.
- **Operations:**
  - `plan`: Persists structured test criteria and regression requirements.
  - `review`: Generates a read-only diff, impact, instruction-drift, and risk-test review packet (`review_context_sha`).
  - `assess`: Validates JUnit XML, TAP, or exit code test reports against criteria.
  - `assess_semantic`: Evaluates unattested semantic claim JSON artifacts anchored to current revision.
  - `assess_browser`: Validates browser evidence (`pilah-browser-evidence-v1`) and Playwright visual/contrast QA reports.
  - `assess_release`: Evaluates signed release manifests against pinned user-local keys and acceptance registries.
  - `verify_handoff`: Verifies reviewer handoff packets and prevents stale revision claims.

### 4. `pilah_evidence`
Tracks task lifecycle, checkpoints, and Maker-Checker progress.
- **Operations:**
  - `task_start`: Initializes a tracked task and plan.
  - `task_checkpoint`: Records intermediate state and touched files.
  - `task_status`: Queries active task progress and recovery state.
  - `task_handoff`: Transitions task to a reviewer with frozen criteria.
  - `audit`: Records structured review results.
  - `task_loop_check`: Detects repeated file reads, failing commands, or thrashing.

---

## 4. Security, Trust & Sandbox Boundaries

- **Local-Only Execution:** Zero network calls, telemetry beacons, or external analytics.
- **Workspace Authorization:** Rejects any read or index request outside explicitly authorized paths (`pilah allow`).
- **Path Traversal & Symlink Defense (`src/path-guard.mjs`):** Validates all paths, resolves real canonical targets, and rejects directory-traversal attempts (`../`) and unauthorized symlinks.
- **Data Isolation:** User databases reside under user-owned local paths (`~/.local/share/pilah/` or OS equivalent). Temporary files use secure `0o600` permissions.

---

## 5. Benchmarks & Verification Standards

- **Evidence Integrity:** PILAH distinguishes local unit tests from live installed-host evidence. Local pass reports are marked as local proof, leaving independent external acceptance gates explicit.
- **Cost Metrics:** Evaluated by cost per accepted task rather than raw tokens-per-turn.
- **Dependency Invariant:** No new third-party dependencies are allowed. Claims are verified against actual reproducible fixtures.
- Any unproven or hypothetical savings are strictly treated as unverified, unproven, or pending until confirmed by external evaluator benchmarks.
