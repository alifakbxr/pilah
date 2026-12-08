# PILAH — Agentic Harness Architecture & Upgrade Design

## 1. Repository Audit Summary (Baseline v1.3.2)

- **Codebase footprint:** `45` core modules in `src/` (`8,411` lines), `23` CLI/hook scripts in `scripts/` (`2,625` lines), `22` benchmark modules in `benchmarks/` (`1,525` lines), zero external runtime dependencies (Node.js built-ins + `node:sqlite`).
- **Public MCP contract:** 4 lazy tools (`pilah_context`, `pilah_impact`, `pilah_verify`, `pilah_evidence`), `5,546` bytes minimal schema (654 bytes below the `6,200`-byte ceiling), 6/6 dual-era stdio protocol compatibility (`2026-07-28` + legacy `2024-10-07`–`2025-11-25`).
- **Confirmed bottlenecks & architectural gaps:**
  1. **Single-file edit triggers full repository re-read & re-parse:** `src/scanner.mjs` reuses cached hashes in `discover()`, but `src/engine.mjs` (`sync()`) re-reads every unchanged file from disk and runs `createGraph()` across the entire repository whenever any single file changes.
  2. **No native tool output compression:** Verbose `git diff`, `git status`, build logs, check runner logs, and search outputs have no deterministic local compressor to reduce token ingestion while preserving errors and stack traces.
  3. **Static workflow heuristics without repository/impact adaptation:** `planTaskWorkflow()` classifies tasks from prompt text alone, without adapting role topology, exploration caps, and context budgets to repository size and affected file count.
  4. **Fragmented behavioral integrity reporting:** `src/task-activity.mjs` emits raw loop warnings without a 4-layer aggregator separating deterministic facts, rolling behavioral drift, optional local AI analysis boundaries, and provenance-backed verdicts (`VERIFIED`, `NEEDS_REVIEW`, `INCOMPLETE`, `BLOCKED`, `FAILED`).
  5. **No formal optional extension host:** Optional capabilities (custom filters, integrity analyzers, harness adapters) lack a versioned, permission-scoped, error-isolated lifecycle contract.

## 2. Reference Architecture Synthesis

| Reference | Pattern Adopted in PILAH | What Is Deliberately Avoided |
| --- | --- | --- |
| **Antigravity Plugin & Skill Ecosystem** | Dynamic multi-root Skill discovery, frontmatter metadata caching, progressive disclosure | Hardcoded skill catalogs or dumping full skill directories into context |
| **`INK-Q/agy-fast`** | Head-tail output folding, compact bounded context budgets, multi-file slice batching | Invasive host overrides or unverified vendor performance claims |
| **`rtk-ai/rtk`** | Deterministic sub-10ms command-aware output filtering (`git`, build, check logs, search) preserving errors/stack traces | External Rust binary dependency or destructive loss of failure diagnostics |
| **`obra/superpowers`** | Progressive 3-level disclosure, phase-gated workflows, explicit verification discipline | Forcing heavy multi-stage ceremonies on simple single-file edits |
| **`letta-ai/letta`** | Layered persistent memory (session, task, project, repository graph, workflow checkpoints) in SQLite | Heavy external memory servers or unbounded raw transcript persistence |
| **`deepseek-ai/deepseek-harness` (Cordis)** | Reversible-effect extension host (`register`/`dispose`), strict capability & permission boundaries, error isolation | Rewriting core runtime into a heavy plugin kernel or breaking native Antigravity flow |
| **Binoculars (`arXiv:2401.12070`) & AI detection literature** | Process-evidence-first verification; optional local-only model adapter strictly advisory, never sole blocker | Probabilistic AI-authorship accusations or false-positive blocking |

## 3. Target Next-Generation Architecture

1. **Incremental Graph Indexing (`src/scanner.mjs`, `src/engine.mjs`):**
   - `patchGraph()` re-parses only modified source files when the file set and alias config (`package.json`, `tsconfig.json`, `jsconfig.json`, `composer.json`) are unchanged, splicing updated `file:`/`symbol:`/`feature:` nodes and `DECLARES`/`IMPORTS`/`CONTRIBUTES_TO`/`MAY_TEST` edges with cached SQLite graph rows.
   - Falls back automatically to full `createGraph()` on file additions, deletions, renames, or alias config updates so graph output remains 100% deterministic and identical.
2. **Native Tool Output Filter (`src/output-filter.mjs`, `scripts/pilah.mjs`):**
   - Zero-dependency deterministic filters for `git_status`, `git_diff`, `check_output`, `build_log`, `search_output`, and `auto` detection.
   - Deduplicates repeated lines (`(×N)`), groups paths/matches, applies head-tail folding under explicit line/char budgets, and preserves 100% of error lines, failure assertions, and stack traces.
3. **Adaptive Optimization Strategy (`src/adaptive-strategy.mjs`, `src/engine.mjs`):**
   - Computes task tier (`small` | `medium` | `large` | `high_risk`) from task complexity, risk, repository file count, and affected file count.
   - Outputs role topology, recommended context budget (`budget_tokens`), exploration cap, skill activation policy, and verification gate inside `pilah_context(action="plan")` without adding bytes to `tools/list`.
4. **4-Layer Agent Integrity & Behavioral Verifier (`src/integrity-verifier.mjs`):**
   - **Layer 1 (Deterministic Execution & Tool Telemetry):** objective event counts, unverified writes after latest check, repeated failing commands, repeated reads.
   - **Layer 2 (Behavioral & Workflow Drift):** complexity-calibrated exploration ratio, rework ratio, verification coverage.
   - **Layer 3 (Optional Local AI Analysis Boundary):** opt-in local-only adapter interface; disabled by default, zero cloud calls, strictly advisory.
   - **Layer 4 (Integrity Aggregator):** computes `VERIFIED` | `NEEDS_REVIEW` | `INCOMPLETE` | `BLOCKED` | `FAILED` with provenance and `human_review_required` flag.
5. **Reversible Extension Host (`src/extension-host.mjs`):**
   - Lightweight, permission-checked registry for optional output filters, integrity analyzers, and context enrichers with `register()`, `dispose()`, and full error isolation.

## 4. Compatibility & Security Guarantees

- Four-tool MCP contract (`pilah_context`, `pilah_impact`, `pilah_verify`, `pilah_evidence`) and `< 6,200`-byte schema budget (`5,546` bytes minimal profile) remain intact.
- Native Node.js (`>=22.13.0`), zero external runtime dependencies, local-first, zero cloud APIs.
- All extension hooks, skill metadata, and command outputs are treated as untrusted input with bounded sizes and isolated error handling.

## 5. Reproducible Local Benchmark Results (`npm run benchmark:harness`)

Measured locally on Linux (Node `26.13.1`, 301-file fixture with 45-line modules, median of 5 runs):

| Metric | Before (Full Rebuild) | After (Incremental / Filtered) | Measured Delta |
| --- | --- | --- | --- |
| Single-file edit graph sync (median) | `69.82 ms` (`301` files parsed) | `11.90 ms` (`1` file parsed, `298` reused) | **5.87× faster (`-83.0%`)** |
| Warm no-change sync (median) | `9.51 ms` | `9.51 ms` | Baseline parity |
| Native output filter (`201` check lines + `1` failure) | `6,826` chars | `170` chars (`2.08 ms`, error preserved) | **`-97.5%` chars** |

> Scope boundary: these are reproducible local deterministic Node.js latency and character-reduction measurements, not provider-reported LLM token or model-quality benchmarks.

