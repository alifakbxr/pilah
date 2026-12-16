# Changelog

All notable changes to PILAH will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.4.1] - 2026-12-16

### Fixed
- **Task-Bound & Revision-Bound Verification (`src/integrity-verifier.mjs`, `src/engine.mjs`, `scripts/pilah.mjs`):** `assessTaskIntegrity()` now resolves verification strictly through `task_verification_links`, `task_acceptance_plans`, `acceptance_plans`, `task_checkpoints`, and the live `currentRevision` instead of reading the latest workspace-wide run. Rejects unlinked runs, cross-task runs, stale revisions, older checkpoints, unbound plans, empty acceptance scopes, and malformed evidence relationships, and explicitly reports `verification_scope`, `independent_attestation: "none"`, and partial hook activity coverage.
- **Cross-Platform Path Containment (`src/path-guard.mjs`):** `isSafeRelative()` now rejects Windows drive-letter paths (`^[A-Za-z]:`) and UNC prefixes (`\\`) on all platforms.

### Added
- **Isolated A/B Benchmark Runner & Paired Stats (`benchmarks/run-ab.mjs`, `benchmarks/ab-tasks-12.mjs`, `benchmarks/ab-stats.mjs`):** Pinned baseline to official `v1.4.1` (`fe2e7079ce6290ef25eea358fb877cc602ecda63`), removed `--dangerously-skip-permissions`, replaced real user plugin mutation with dedicated temporary `HOME`/plugin isolation, required explicit `--approve-live` for live runs, added a 12-task representative suite with protected spec fingerprints, and added paired bootstrap CI, exact McNemar's test, and Cost per Verified Task proxies.
- **Test Integrity & CI (`scripts/mutation-test.mjs`, `.github/workflows/ci.yml`):** Added bounded critical-module mutation testing, seeded property/stateful tests, 15-case task-integrity tests, and `mcp:check` + `benchmark:integrity` CI gates.
- **Zero-Turn Inline Hook Impact & Official Antigravity Inline UX (`src/hook-impact.mjs`, `src/hook-session.mjs`, `src/hook-status.mjs`):** Synchronously computes bounded reverse-import blast radius inside `PreInvocation` when indexed targets exist (avoiding lazy-MCP schema discovery turns), gates follow-up `invocationNum > 0` calls within the same turn via `last_input_hash` (preserving cadence/hint hashes across `PostInvocation` and resetting on `Stop`), and surfaces compact user-only status badges via Antigravity's host-documented `systemMessage.metadata.user_markdown`.
- **Graph Engine `pilah-graph-v4` (`src/scanner.mjs`, `src/graph.mjs`):** Adds multiline ESM `import`/`export`, dynamic `import()` (including comments, static template literals, and import attributes), CommonJS re-exports, string-safe JSONC `tsconfig.json`/`jsconfig.json` parsing with folder-scoped exact and wildcard aliases, monorepo cross-package `package.json` `exports`/`main`/`module`/`source`/`#imports` resolution, and multi-hop chained barrel propagation.
- **Smarter Task-Aware Activation (`src/task-classifier.mjs`):** Suppresses false-positive activations on pure read-only informational questions and ordinary code function/method signatures while preserving security/migration mutation recall and expanding monorepo/shared-contract/alias/dynamic-import detection.
- **Multi-Layer Token & Context Optimization:**
  - **Input Compression (`src/context-compressor.mjs`):** Deterministic prose compression (`compressContextText`) preserving code blocks, inline code, paths, commands, and security directives, plus SHA-256 cross-turn fragment deduplication (`deduplicateContextFragments`).
  - **Command-Aware Output Filtering & Tee Recovery (`src/output-filter.mjs`):** Command-aware filtering (`git_log`, `git_status`, `git_diff`, `test_output`, `build_log`, `search_output`, `file_listing`, `package_meta`, `json_output`), backward tool-history masking (`pilah filter --mask-history`), and bounded Tee raw output recovery (`pilah filter --raw <id>`, `0o600` permissions, 50-file circular retention).
  - **Targeted Slicing & Distillation (`src/context-slices.mjs`):** Bounded `path:start-end` slices (`pilah_context(action="slices")`) and signature-preserving body distillation (`pilah skeleton --distill`).
  - **Orchestration & Adaptive Strategy (`src/orchestration-advisor.mjs`, `src/adaptive-strategy.mjs`):** 5-tier complexity classification and subagent spawn-tax guardrails (`pilah_context(action="orchestration")`).
  - **Compact Continuity (`src/compact-continuity.mjs`):** Token-budgeted task continuity bundles and post-compact filesystem/git drift verification (`pilah_context(action="compact_continuity")`).
  - **Task Integrity & Loop Detection (`src/integrity-verifier.mjs`, `src/task-audit.mjs`):** 4-layer deterministic task integrity checks (`pilah integrity`) and argument-aware tool loop detection (`pilah_evidence(operation="task_loop_check")`).
  - **Native Runtime Visibility & SEP-1865 Interactive MCP App (`scripts/statusline.mjs`, `src/hook-status.mjs`, `src/hook-ledger.mjs`, `src/mcp-status-app.mjs`):** Session-isolated runtime status (`runtime-sessions/<sha256>.json`), honest state transitions (`PostInvocation -> Waiting`, stale active -> `Degraded`, missing -> `Unknown`), accurate `unknown` terminal outcome when exit code is absent, deterministic task complexity classification (`src/task-classifier.mjs`), revision-cached context assembly (`pilah_context(action="assemble")`), interactive SEP-1865 MCP App status card (`ui://pilah/status.html` via `pilah_context` `_meta.ui.resourceUri`, `ui/initialize` handshake, host theme/CSS variable sync, `ResizeObserver` auto-resize, `Refresh` `tools/call`, and strict parent/JSON-RPC/CSP hardening), `pilah activity` / `pilah trace` CLI commands, and native Antigravity CLI `statusLine.command`.
  - **Hardened Compression, Continuity & Output Filtering (`src/context-compressor.mjs`, `src/compact-continuity.mjs`, `src/output-filter.mjs`):** Protected tilde/unclosed code fences, tables, negations, and stack traces with explicit `budget_overflow` reporting; PHPUnit/Pest/Composer/TypeScript/ESLint output recognition; bounded `barrel_consumers` in `src/graph.mjs`.
  - **Reproducible A/B Benchmark Runner (`benchmarks/run-ab.mjs`):** Controlled `v1.4.0` vs candidate paired runner with `--dry-run` self-check, alternating order, and independent `node --test` acceptance verification.
  - **Visual & Browser Verification (`src/browser-evidence.mjs`):** Deterministic grading of browser/contrast QA reports in `pilah_verify(operation="assess_browser")`.
  - **Extension Host (`src/extension-host.mjs`):** Permission-scoped local extension hooks integrated into `Engine.sync()`.

### Changed
- **Database Schema (`v3 -> v4`):** Removed obsolete skill-tracking tables (`skill_usage`, `skill_recommendation_state`) via safe transactional migration in `src/storage.mjs` while preserving all workspace, graph, task, review, and evidence data.
- **Lifecycle Hooks & Default Mode:** Fresh installations default to `on-demand` mode (`getPilahMode()`), keeping lightweight lifecycle observation active without automatic `SessionStart` policy injection while preserving explicit `always-on` settings. `PreInvocation` reads the documented `lastUserInput` field first (falling back to legacy `prompt`/`userInput` only when absent). Simplified `PreInvocation` and `PostToolUse` hooks to eliminate duplicate skill-catalog scanning and dashboard overhead; streamlined `ALWAYS_ON_POLICY` in `src/hook-session.mjs`.
- **Documentation:** Consolidated documentation to the core guides (`README.md`, `docs/README.md`, `docs/getting-started.md`, `docs/configuration.md`, `docs/architecture.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `SECURITY.md`).

### Removed
- Removed Skill Discovery & Routing (`skill-catalog`, `skill-discovery`, `skill-ranking`, `skill-metadata-cache`, `skill-usage`, `skill-eval`, `capability-router`, `skill-guidance`, `scripts/skill-usage-hook.mjs`), which is handled natively by Antigravity.
- Decommissioned the MCP App Dashboard (`src/mcp-app.mjs`, `src/dashboard-model.mjs`, `ui://pilah/app.html`).
- Removed unused wrapper modules (`managed-agent-manifest`, `workflow-router`, `data-intelligence`, `efficiency-engine`) and obsolete benchmark/test files.

### Known Limitations
- **Performance & Quota Claims:** Matched 30-trial Gemini 4 Neon Medium benchmarks confirm 100% zero-call exit on simple single-file tasks (`-7.2%` median latency vs Native) and 100% live `pilah_impact` adoption on 109-file cross-file tasks (`-2` median tool calls, `+2.0%` median latency vs Native); `10x` speedup and `>90%` quota reduction remain **not proven**. Separate Gemini Hydrogen Free tier coverage (`#196`) remains open.
- **External Release Gate:** Independent third-party F01–F18 application acceptance and Ed25519 signed release approval (`#188`) remain external blockers before package publication.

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
