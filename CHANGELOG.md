# Changelog

All notable changes to PILAH will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.5.0] - 2026-12-10

### Added
- **Forensic Runtime Audit & Optimization Hardening (2026-12-14):**
  - Completed comprehensive forensic runtime trace and call graph analysis across all 82 ESM files and lifecycle hooks (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`).
  - Identified and resolved the AutoFilter reality gap: surfaced `auto_filter` status and advisory directly in `pilah doctor` (`scripts/pilah.mjs`), and verified Layer B command-aware output filtering (`git status` 78.5% compression, `node --test` 83.2% compression).
  - Streamlined `ALWAYS_ON_POLICY` in `src/hook-session.mjs` (312 B -> 215 B, -31.1% SessionStart token tax) and deduplicated its export into `scripts/hook.mjs`.
  - Consolidated `PostToolUse` `read_file`/`view_file` hooks by integrating `recordObservedSkillUse` into `scripts/file-hook.mjs` and removing the redundant `skill-usage-hook.mjs` spawn from `hooks.json` (-50% hook process spawns on file reads).
  - Clarified token accounting methodology: explicitly separated local character heuristic proxies (`chars / 4`) from official provider billing tokens and prompt caching economics.
  - Published comprehensive forensic reports: `AUDIT_SUMMARY.md`, `RUNTIME_TRACE.md`, `TOKEN_COST_AUDIT.md`, `BOTTLENECKS.md`, `FEATURE_EFFECTIVENESS.md`, `BENCHMARK_BASELINE.md`, `OPTIMIZATION_PLAN.md`, `BENCHMARK_AFTER.md`, and `SECURITY_REVIEW.md`.

- **Multi-Layer Token Optimization Engine (Layers A–E):**
  - **Layer A (Semantic Instruction Compression):** Implemented `src/context-compressor.mjs` (`compressContextText`, `deduplicateContextFragments`) with 100% verbatim preservation of code blocks, inline code, paths, commands, and security directives (42.0% input reduction).
  - **Layer B (Command-Aware Output Reducers & Tee Recovery):** Upgraded `src/output-filter.mjs` with command-aware filtering (`git log`, `git status`, test runners, file listings, build logs, search outputs, package metadata) achieving 74.8% to 95.7% token reduction, tool-history masking (`pilah filter --mask-history`), and CLI compression (`pilah filter --compress [--level]`). Added RTK-style Tee Raw Output store (`saveRawOutputForRecovery`) with circular 50-file retention, POSIX `0o600` permissions, traversal guards, and single-line recovery hints (`pilah filter --raw <id>`).
  - **Layer C (Targeted Slicing & Context Deduplication):** Added `deduplicateContextFragments` using SHA-256 fingerprinting to eliminate repeated context reads (57.0% reduction) and targeted line-window slicing (`pilah skeleton --distill`) with deterministic distillation of long code slices.
  - **Runtime & CLI Parity Wiring:** Wired `ExtensionHost` into `Engine` initialization and `sync()`, wired `verifyPostCompactState` into `compact_continuity`, `detectToolCallLoop` into `task_loop_check` and efficiency telemetry, `assessVisualQaReport` into `pilah_verify(assess_browser)`, added `pilah managed-agent` CLI manifest scaffolding (`src/managed-agent-manifest.mjs`), and enriched `dashboardSnapshot()` with normalized model payloads (`src/dashboard-model.mjs`), latest checkpoint, decisions, next action, and dynamic tool schema byte sizing.
  - **Layer D (Agent Efficiency & Subagent Tax Router):** Added `src/orchestration-advisor.mjs` with 5-tier task complexity routing (`SIMPLE`, `STANDARD`, `COMPLEX`, `PARALLELIZABLE`, `HIGH_RISK`) and subagent spawn tax calculation (`estimateSubagentTax`) saving 65.7% tokens on routine tasks.
  - **Layer E (Compact Continuity & State Verification):** Added `src/compact-continuity.mjs` with 3-tier token-budgeted state distillation (95.6% reduction) and post-compact filesystem/git drift verification (`verifyPostCompactState`).
  - **Antigravity Data Intelligence:** Added read-only `src/data-intelligence.mjs` (`gatherContextIntelligence`) with provenance tracking, confidence decay scoring, and strict secret filtering.
  - **Benchmarking & Validation:** Added `benchmarks/optimization-suite.mjs` measuring 12 reproducible developer workloads (74.2% overall weighted reduction) with 100% quality invariant preservation, and comprehensive test suite (`tests/deep_optimization.test.mjs`).
  - **Comprehensive Technical Documentation:** Added 6 technical specifications in `docs/`: `RESEARCH_REFERENCE_PROJECTS.md`, `TOKEN_OPTIMIZATION_ARCHITECTURE.md`, `ANTIGRAVITY_DATA_INTELLIGENCE.md`, `COMPACT_CONTINUITY.md`, `AGENT_EFFICIENCY.md`, and `BENCHMARK_METHODOLOGY.md`.
- **PILAH Dashboard UI/UX Audit & Total Refactor (`ui://pilah/app.html`):**
  - Completely redesigned the MCP App Dashboard from an internal 8-tab diagnostic view into a minimal, human-readable 6-section Information Architecture (`Overview`, `Activity`, `Project Context`, `Performance`, `Settings`, `Advanced / Diagnostics`).
  - Implemented `src/dashboard-model.mjs` pure presentation model (`normalizeSystemStatus`, `normalizeProjectContext`, `normalizePerformance`, `normalizeActivityTimeline`) with zero external runtime dependencies.
  - Added real-time instruction drift detection (`inspectInstructionDrift`) and local conversation switcher (`scanConversationHistory`).
  - Added responsive side-rail to narrow panel layouts (`@container (max-width: 480px)` and `@media (max-width: 860px)`) supporting narrow Antigravity side-panes down to 320px.
  - Enforced complete light/dark theme CSS variable parity (`:root` and `@media (prefers-color-scheme: dark)`).
  - Isolated developer diagnostic tools (5-stage hook lifecycle pipeline, dual SVG memory graph, MCP workbench, Checker audit reviews) cleanly under `Advanced / Diagnostics`.
  - Added 15-scenario verification test suite (`tests/dashboard_refactor.test.mjs`) and Playwright headless Chrome visual verification suite.
- **Native Runtime Visibility & CLI Statusline:**
  - Implemented `scripts/statusline.mjs` and `scripts/statusline.sh` providing native statusline integration for Antigravity CLI (`agy`) via `statusLine.command`.
  - Added 9-state runtime lifecycle (`Enabled`, `Idle`, `Analyzing`, `Preparing Context`, `Executing`, `Verifying`, `Completed`, `Error`, `Disabled`) with atomic state file (`pilah-runtime-status.json`) and 5-minute stale auto-demotion.
- **Adaptive Optimization Profiles:**
  - Added `selectAdaptiveStrategy` with explicit task complexity profiles (`minimal`, `standard`, `advanced`, `intensive`) and worker-cost guardrails.
- **Efficiency Engine:**
  - Added prompt cache hit-rate tracking (latest turn vs cumulative), repeated file read detection, and user-only `PreInvocation` cache-TTL advisories.
- **Skill Quality Rubric:**
  - Added deterministic clean-room skill evaluation (`assessSkillCatalogQuality`) for validating skill triggers and scope boundaries.
- **Documentation Overhaul:**
  - Consolidated documentation into a clean 3-guide core structure (`getting-started.md`, `configuration.md`, `architecture.md`), removing 40+ obsolete research notes, competitor analyses, and internal backlog files.

---

## [1.4.0] - 2026-12-08

### Added
- **`O(|changed|)` Incremental Graph Indexing:** Single-file edits re-parse only changed files and patch SQLite incrementally (5.87× faster than full rebuild).
- **Exact Direct Importers:** `pilah_impact` returns depth-1 `IMPORTS` edges per file, resolving direct consumers in 1 call with 0 extra reads.
- **Hybrid `batch_query`:** `pilah_context(action="batch_query")` returns 1-line symbol signatures plus bounded indexed text matches.
- **Native Output Compressor:** `pilah filter` strips repetitive noise from `git_status`, `git_diff`, check logs, and test outputs while preserving 100% of errors.
- **Antigravity v2.39 Alignment:** Support for `~/.agents/skills` discovery, `Stop` hook, and MCP App font inheritance.

---

## [1.3.2] - 2026-12-07

### Added
- **Interactive Hook Guidance:** Added bulleted `SessionStart` Always-On banner and deduplicated `[PILAH Loop Advisory]` warnings on repeated file reads or failing commands.
- **Hook Inspector CLI:** Added `pilah hooks [--limit 15]` to inspect active mode and recent lifecycle events.

---

## [1.3.1] - 2026-12-07

### Fixed
- **Hook Deduplication:** Split `read_file` matchers so `scripts/hook.mjs` runs once per read instead of twice.
- **Dashboard Hardening:** Added strict Content-Security-Policy meta tag, `:focus-visible` styles, and invalid date guards in `src/mcp-app.mjs`.

---

## [1.3.0] - 2026-12-06

### Added
- **Agent Harness:** Instruction-tier reporting, Maker–Checker guidance, SQLite schema v3 progress logs, explicit reviewer handoff, and revision-bound Checker audits.
- **Static Audit Contract Diagnostics:** `pilah_evidence(operation="audit")` argument errors return a static, redacted hint without adding bytes to `tools/list`.
- **Dual-Era MCP Support:** Support for modern (`2026-07-28`) and legacy (`2024-10-07`, `2024-11-05`, `2025-03-26`) protocol version handshakes.

---

## [1.2.0] - 2026-12-01

### Added
- **Skill Discovery & Routing:** Read-only metadata inventory across workspace, personal, global, and plugin skills with deterministic ranking.
- **Task Continuity:** Durable task state, checkpoints, and handoff state via `pilah_evidence`.

---

## [1.1.0] - 2026-11-28

### Added
- **Stable MCP Baseline:** Consolidated native-first workflow around 4 MCP tools: `pilah_context`, `pilah_impact`, `pilah_verify`, and `pilah_evidence`.
- **Headless Audit & A/B Quality:** Added offline headless-capture auditing and fail-closed A/B quality classification.

---

## [1.0.3] - 2026-11-25

### Fixed
- Supported standard protocol versions `2024-11-05`, `2024-10-07`, and `2025-03-26` on Google Antigravity.
- Enhanced cache freshness validation and updated CLI host check diagnostics.

---

## [1.0.0] - 2026-11-24

### Added
- Initial public release of PILAH (Project Intelligence, Logic, Analysis & Handoffs).
- Zero external runtime dependencies, built on native Node.js and SQLite.
