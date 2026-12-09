# Changelog

All notable changes to PILAH will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.5.0] - 2026-12-09

### Added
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
