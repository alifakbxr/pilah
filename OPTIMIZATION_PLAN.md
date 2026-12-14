# PILAH Optimization & Remediation Plan

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Objective:** Transform PILAH into a truly net-positive, low-latency, high-impact intelligence layer.

---

## 1. Remediation Priority Framework

```mermaid
flowchart TD
    P0["P0: Critical Real-World Impact (Immediate)"] --> P1["P1: Token & Latency Streamlining"]
    P1 --> P2["P2: Architectural Refinement"]
    P2 --> P3["P3: Benchmark & Governance Rigor"]
```

---

## 2. Detailed Action Items

### P0: Critical Real-World Impact (Immediate)
1. **P0.1: Surface AutoFilter in `pilah doctor` and Onboarding**
   - **Problem:** Users experience zero command output compression because `auto_filter` defaults to `false`.
   - **Action:** Update `scripts/pilah.mjs` (`pilah doctor`) to display:
     `AutoFilter: off (recommend running 'pilah autofilter on' to save up to 80% tokens on test runs)`.
   - **Status:** IMPLEMENTED (`scripts/pilah.mjs`).
2. **P0.2: Trivial Prompt Fast-Path in `src/skill-guidance.mjs`**
   - **Problem:** Trivial user inputs ("ok", "continue", "yes") incur 50–60ms SQLite disk checks.
   - **Action:** Exit immediately in `recommendSkillGuidance` if prompt is <= 7 words without technical keywords unless an active recorded task is present.
   - **Status:** IMPLEMENTED (`src/skill-guidance.mjs` short-circuits before `routeCapabilities` when no active task/recovery exists).

### P1: Token & Latency Streamlining
1. **P1.1: Condensed `ALWAYS_ON_POLICY`**
   - **Problem:** 312 characters (~78 tokens) injected unconditionally into every session.
   - **Action:** Streamline policy to 215 characters while preserving core contract rules (Native first, scoped MCP for cross-file risk, evidence required).
   - **Status:** IMPLEMENTED (`src/hook-session.mjs`, `scripts/hook.mjs`).
2. **P1.2: Lazy Evaluation of Discovered Workspaces**
   - **Problem:** `loadAntigravityWorkspaces` scans multiple configuration directories on every hook call.
   - **Action:** Leverage in-memory TTL caching (10s) and fast stat checking.
   - **Status:** VERIFIED (`src/security.mjs`).

### P2: Architectural Refinement
1. **P2.1: Consolidate PostToolUse File & Skill Usage Hooks**
   - **Problem:** Spawning two separate `node` processes (`skill-usage-hook.mjs` + `file-hook.mjs`) on every `read_file`/`view_file` added ~55ms redundant overhead.
   - **Status:** IMPLEMENTED (`scripts/file-hook.mjs` invokes `recordObservedSkillUse` directly; duplicate `hooks.json` entry removed, cutting `read_file` hook spawns by 50%).
2. **P2.2: AST Graph Incremental Invalidation**
   - **Problem:** Avoid re-parsing unchanged files when `pilah_context` is invoked.
   - **Status:** VERIFIED (`src/scanner.mjs:79` and `src/engine.mjs:91` skip reading/parsing files whose `mtime_ms`, `ctime_ms`, and `bytes` match cached SQLite records).

### P3: Benchmark & Governance Rigor
1. **P3.1: Strict Token Accounting Protocol**
   - **Action:** Deprecate unqualified "Tokens Saved" labels based on `chars / 4`.
   - **Status:** IMPLEMENTED (`benchmarks/optimization-suite.mjs` reports exact `total_baseline_chars` / `total_optimized_chars` and explicitly labels `token_estimation_method: 'ceil(chars/4)_local_heuristic'`).
2. **P3.2: Automated Regression Gate for Injected Prompts**
   - **Action:** Tighten CI check asserting `ALWAYS_ON_POLICY` remains <= 225 chars.
   - **Status:** IMPLEMENTED (`tests/prompt_budget.test.mjs`).
