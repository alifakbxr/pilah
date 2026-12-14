# Research & Reference Projects Analysis

This document details the source-level technical investigation of external reference projects and ecosystem repositories studied during PILAH 1.5.0:

1. **RTK** (`rtk-ai/rtk`) — Rust CLI token-reduction proxy & raw output tee
2. **Caveman** (`juliusbrussee/caveman`) — Instruction compression & subagent spawn-tax modeling
3. **AGY Fast** (`INK-Q/agy-fast`) — Antigravity-focused multi-file slicing & symbol outliners
4. **Google Gemini Ecosystem** (`google-gemini/demolab`, `gemini-cli`, `gemini-managed-agents-templates`) — Loop guards, visual contrast verification, model profiles & context distillation

Every technique was evaluated on source code structure, failure modes, security boundaries, license terms, and suitability for PILAH's zero-dependency Node.js architecture.

---

## 1. Reference Projects Overview

| Dimension | RTK | Caveman | AGY Fast |
| :--- | :--- | :--- | :--- |
| **Repository** | `github.com/rtk-ai/rtk` | `github.com/juliusbrussee/caveman` | `github.com/INK-Q/agy-fast` |
| **Language / Runtime** | Rust CLI (`src/cmds/`, `src/core/`) | Go & TypeScript (`shrink/`, `mem/`, `packages/subagent-tax/`) | TypeScript / Node.js MCP (`src/`) |
| **License (Verified)** | **Apache-2.0 License** (`LICENSE`) | **Apache-2.0 License** (`LICENSING.md` v3.0+; legacy v2 under `LICENSE-MIT`) | **MIT License** (`LICENSE`) |
| **Core Value Proposition** | Command-specific CLI filtering & Tee raw output recovery | Semantic prompt/instruction reduction & subagent spawn-tax modeling | Multi-file line slicing, batch search & AST outliners |
| **PILAH Target Layer** | Layer B (`src/output-filter.mjs` & `scripts/pilah.mjs`) | Layer A (`src/context-compressor.mjs`) & Layer D (`src/orchestration-advisor.mjs`) | Layer C (`src/context-slices.mjs`, `src/engine.mjs`) |

---

## 2. Source-Level Technical Deep Dive

### 2.1 RTK (`rtk-ai/rtk`)

#### Architecture & Inspected Modules
- `src/cmds/`: Language-grouped command output filters:
  - `src/cmds/git/` (`git_cmd.rs`, `diff_cmd.rs`, `gh_cmd.rs`): Summarizes `git status`, compacts commit logs, and collapses repetitive diff context while retaining changed hunks.
  - `src/cmds/js/` (`npm_cmd.rs`, `tsc_cmd.rs`, `vitest_cmd.rs`, `lint_cmd.rs`) & `src/cmds/rust/` (`cargo_cmd.rs`, `runner.rs`): Strips verbose progress noise and passing test churn while preserving compiler diagnostics and failures.
- `src/core/tee.rs` & `src/core/tee_file.rs`: Tee store persisting verbatim raw output to local disk with single-line recovery hints when output is filtered or truncated.

#### Limitations & PILAH Adaptation
- **Compiled Binary Constraint:** RTK distributes a native Rust binary proxy. PILAH avoids compiled binary dependencies, implementing command-aware filtering (`detectOutputKind`, `filterGitLog`, `filterFileListing`, `filterPackageMeta`, `filterJsonOutput`) and Tee recovery (`saveRawOutputForRecovery`, `readRawOutputForRecovery`) natively in pure Node.js ESM (`src/output-filter.mjs`).
- **Hardened Storage:** PILAH stores raw captures under `$PILAH_DATA_DIR/raw_output/<kind>-<hash12>.log` with POSIX `0o700` directory / `0o600` file permissions, ID validation, symlink/traversal rejection via `fs.realpathSync`, and 50-file circular rotation.

---

### 2.2 Caveman (`juliusbrussee/caveman`)

#### Architecture & Inspected Modules
- `shrink/shrink.go`: Prose instruction shrinker designed to preserve fenced code and technical literals while reducing English prose filler.
- `packages/subagent-tax/` (`run.mjs`, `METHOD.md`): Empirical methodology quantifying the fixed initialization prompt overhead of spawning subagents versus single-agent execution.
- `mem/` (`bm25.go`, `store.go`): Local SQLite + BM25 search helpers bounded by strict recall token budgets.

#### Limitations & PILAH Adaptation
- **Extreme Prose Compression Risks:** Aggressive grammatical stripping ("caveman speak") can introduce ambiguity into safety rules or subtle acceptance criteria.
- **PILAH Strategy:** `src/context-compressor.mjs` (`compressContextText`) conservatively removes filler preambles while protecting fenced code blocks, inline backticks, and any line containing `MUST`, `NEVER`, `REQUIRED`, `FORBIDDEN`, `DO NOT`, `PROHIBITED`, `CRITICAL`, `WARNING`, or `SECURITY` verbatim. `src/orchestration-advisor.mjs` adopts subagent spawn-tax modeling (`estimateSubagentTax`) to prevent unnecessary multi-agent overhead on routine tasks.

---

### 2.3 AGY Fast (`INK-Q/agy-fast`)

#### Architecture & Inspected Modules
- `src/tools/read-slices.ts`: Multi-file line-range reader returning bounded excerpts across targets in one tool call.
- `src/tools/batch-search.ts`: Batched multi-query codebase search.
- `src/tools/outliners/` (`ts-js.ts`, `python.ts`, `go-rust.ts`, `brace-scanner.ts`, etc.): Language-specific AST/structural outline extractors.
- `hooks.json` & `src/session-start.ts`: Native Antigravity hook bootstrap and compact schema exposure.

#### Limitations & PILAH Adaptation
- **Tool Count Sprawl:** Exposing many separate fine-grained MCP tools expands the `tools/list` schema sent to the model on every request.
- **PILAH Strategy:** PILAH embeds multi-range slicing (`action: "slices"` via `src/context-slices.mjs`), multi-query lookup (`action: "batch_query"` via `src/graph.mjs`), and lexer-based comment-stripped previews (`action: "skeleton"` via `src/tokens.mjs`) inside its existing 4-tool MCP surface (`5,582` bytes in `minimal` profile / `5,797` bytes in `standard` profile).

---

## 3. Google Gemini Ecosystem & Demolab Intelligence Summary

Investigation of the `google-gemini` organization (`demolab`, `gemini-cli`, `gemini-managed-agents-templates`) informed the following components integrated into PILAH 1.5.0:

| Component | Ecosystem Inspiration | PILAH Module & Runtime Integration | Status |
| :--- | :--- | :--- | :--- |
| **Argument-Aware Loop Detector** | `gemini-cli` loop detection | `src/task-audit.mjs` (`detectToolCallLoop`) wired into `pilah_evidence(task_loop_check)` and MCP Dashboard snapshot | **Wired** |
| **Backward Scanned Output Masking** | `gemini-cli` tool masking | `src/output-filter.mjs` (`maskToolOutputHistory`), CLI `pilah filter --mask-history` | **Wired** (CLI JSON turn masking; host chat histories remain internal to Antigravity) |
| **Gemini Model Catalog Profiles** | Gemini 4 / 3.6 model specs | `src/tokens.mjs` (`GEMINI_MODEL_PROFILES`, `getModelProfile`) wired into `efficiency-engine.mjs` & `orchestration-advisor.mjs` | **Wired** |
| **Subagent Straggler Budgets** | `demolab/skills/deep-research` | `src/orchestration-advisor.mjs` (`subagent_budget`: step caps, straggler cutoff, primary quote requirement) | **Wired** |
| **Visual Contrast QA Grader** | `demolab/skills/nano-banana-parallax` | `src/browser-evidence.mjs` (`assessVisualQaReport`) wired into `pilah_verify(operation="assess_browser")` | **Wired** |
| **Signature-Preserving Slice Distillation** | Context window budgeting | `src/context-slices.mjs` (`distillCodeSlice`) wired into `readContextSlices(..., { distill })` & `pilah skeleton --distill` | **Wired** |
| **Remote Managed Agent Manifest** | `gemini-managed-agents-templates` | `src/managed-agent-manifest.mjs` (`generateManagedAgentManifest`) wired into `pilah managed-agent` | **Wired** |
| **Extension Host (`ExtensionHost`)** | Modular extension hooks | `src/extension-host.mjs` integrated on `Engine({ extensionHost })` during `sync()` | **Wired** |

---

## 4. Comparative Strategy Matrix (RTK / Caveman / AGY Fast)

| Capability | Reference Source | PILAH Decision | Implementation in PILAH | Technical Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **Command-Aware Output Filters** | RTK (`src/cmds/git/`, `js/`, `rust/`) | **ADOPT** | `src/output-filter.mjs` (`detectOutputKind`, `filterGitLog`, `filterFileListing`, `filterPackageMeta`, `filterJsonOutput`) | Achieves 74.8% to 95.7% payload reduction on test, git, build, search, listing, and package logs. |
| **Tee Raw Output Store & Recovery** | RTK (`src/core/tee.rs`, `tee_file.rs`) | **ADAPT** | `src/output-filter.mjs` (`saveRawOutputForRecovery`, `readRawOutputForRecovery`), `scripts/pilah.mjs` (`--tee`, `--raw`), `scripts/hook.mjs` | Zero silent context loss; isolated `0o600` storage under `$PILAH_DATA_DIR/raw_output/`. |
| **External Rust Proxy Binary** | RTK CLI proxy | **REJECT** | Pure Node.js ESM (`>=22.13.0`) | Preserves zero external dependencies and cross-platform installation. |
| **Subagent Spawn Tax Modeling** | Caveman (`packages/subagent-tax/`) | **ADOPT** | `src/orchestration-advisor.mjs` (`classifyTaskComplexity`, `estimateSubagentTax`) | Avoids spawning workers when initialization tax outweighs parallel speedup (**65.7%** benchmark savings). |
| **Lossy Grammar Truncation** | Caveman (`shrink/`) | **REJECT** | `src/context-compressor.mjs` (conservative prose tightening) | Avoids corrupting nuance in technical instructions or acceptance rules. |
| **Code & Safety Directive Protection** | Caveman (`shrink/shrink.go`) | **ADOPT** | `src/context-compressor.mjs` (`compressContextText`) | Guarantees code fences, inline code, paths, and safety keywords remain byte-identical. |
| **Multi-File Line Slicing & Outlines** | AGY Fast (`src/tools/read-slices.ts`, `outliners/`) | **ADAPT** | `src/context-slices.mjs`, `src/tokens.mjs` via `pilah_context(action="slices"\|"skeleton")` | **97.6%** payload reduction vs full-file reads inside existing 4-tool MCP schema. |
| **Fragment Deduplication** | Context reuse across turns | **ADOPT** | `src/context-compressor.mjs` (`deduplicateContextFragments`) wired into multi-slice reads | Replaces duplicate blocks (>80 chars) with compact SHA-256 back-references (**57.0%** savings). |
| **Separate Tool Explosion** | AGY Fast separate tools | **REJECT** | Unified 4-tool MCP (`schemas/mcp-tools.json`) | Keeps standard schema at `5,797` bytes (`minimal` with `_meta`: `5,582` bytes), under `6,200`-byte gate. |
