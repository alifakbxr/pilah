# PILAH Architecture & System Design

PILAH is engineered as an offline, zero-dependency intelligence layer for Google Antigravity. It bridges native agent workflows with deterministic code graph analysis, output compression, and verification contracts.

---

## 1. Operating Philosophy: Native-First

PILAH enforces a strict rule:

> **0 calls for clear tasks; 1 scoped MCP call for cross-file risk. Maker implements; Checker reviews diff and evidence; owner accepts.**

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

### C. Hook Lifecycle Pipeline (`scripts/hook.mjs`, `src/hook-status.mjs`)
- Intercepts Antigravity lifecycle events:
  - `SessionStart`: Injects lightweight operational guidelines (under 350 characters).
  - `PreInvocation`: Analyzes task activity and warns of repetitive loops without model tokens.
  - `PostToolUse`: Records bounded metadata events and updates runtime status.
  - `Stop`: Marks task completion cleanly.
- Maintains runtime state in atomic `pilah-runtime-status.json` with auto-stale demotion after 5 minutes of inactivity.

### D. MCP App Dashboard & Presentation Layer (`src/mcp-app.mjs`, `src/dashboard-model.mjs`)
- Renders an interactive control panel (`ui://pilah/app.html`) inside Antigravity using pure ESM client-side JavaScript, zero external npm runtime dependencies, and strict CSP (`default-src 'none'`).
- Organized into 6 human-first views (`Overview`, `Activity`, `Project Context`, `Performance`, `Settings`, `Advanced / Diagnostics`).
- Answers the 5 core user questions in seconds:
  1. *Is PILAH working?* (Status Hero Card & badge pills).
  2. *What is PILAH doing right now?* (Real-time activity text).
  3. *What information is PILAH preparing?* (Rules, skills, graph nodes, and source matrix).
  4. *Did anything go wrong or get skipped?* (Recent turn box and skipped source reasons).
  5. *Is PILAH actually helping?* (Honest cache hit rate, duplicate read prevention, and output token masking).
- Isolates developer-level diagnostic tools (5-stage hook pipeline, dual SVG graph, MCP workbench, Checker reviews) under `Advanced / Diagnostics`.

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
  - `slices`: Fetch up to 6 bounded, secret-redacted `path:start-end` excerpts (with duplicate fragment deduplication).
  - `skeleton`: Return comment-stripped code previews under compact character budgets.
  - `instructions`: Inventory project instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`), drift, and failure patterns.
  - `freshness`: Check latest verification run freshness against the current source revision.
  - `tokens`: Workspace source-token inventory and local session metadata diagnostics (no fabricated billing savings).
  - `orchestration`: 5-tier complexity classification and subagent spawn-tax recommendation (`single-agent`, `/swarm`, `/teamwork`, `/boost`, `@subagent`).
  - `intelligence`: Read-only provenance-tagged local signals filtered against secret patterns and packed to `budget_tokens`.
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
