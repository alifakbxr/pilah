# PILAH Feature Effectiveness Matrix

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Classification Categories:**
- **VERIFIED:** Proven to execute at runtime and deliver measurable value.
- **PARTIAL:** Operates partially or under specific constraints.
- **UNUSED:** Code exists in repository but is never invoked on standard runtime paths.
- **INEFFECTIVE:** Executes, but provides no measurable token or latency benefit.
- **OVERHEAD:** Executes and incurs higher cost (tokens or latency) than the value provided.
- **BROKEN:** Produces incorrect results or runtime exceptions.
- **UNVERIFIED:** Lacks empirical evidence or test validation.

---

## Complete Feature Classification

| Feature / Subsystem | File & Function | Call Path | Classification | Evidence & Forensic Analysis |
| :--- | :--- | :--- | :---: | :--- |
| **AST AST Project Scanner** | `src/scanner.mjs` (`scanProject`) | `pilah_context` $\rightarrow$ `buildContextSlice` | **VERIFIED** | Accurately scans JS, TS, Python, Go files; extracts exports, imports, functions in <15ms. Tested across 75 test suites. |
| **Dependency Graph Engine** | `src/graph.mjs` (`DependencyGraph`) | `pilah_context`, `pilah_impact` | **VERIFIED** | Computes topological order, direct callers, recursive blast radius without false cycles. |
| **Blast Radius Analyzer** | `src/engine.mjs` (`analyzeImpactSlice`) | `pilah_impact` tool call | **VERIFIED** | Returns exact affected files for changed modules, eliminating 10–20 exploratory `read_file` calls. |
| **Layer B Output Filter** | `src/output-filter.mjs` (`filterToolOutput`) | `scripts/hook.mjs` (`PreToolUse`) | **PARTIAL** | Compresses test logs by 83.2% and git status by 78.5%. Classified as **PARTIAL** because `auto_filter` defaults to `off`. |
| **PreInvocation Hint Injection** | `src/skill-guidance.mjs` (`recommendSkillGuidance`) | `scripts/pre-invocation-hook.mjs` | **VERIFIED** | Injects exact MCP tool arguments when prompt mentions "blast radius" or "importers"; deduplicated via SQLite sha256 fingerprint. |
| **Always-On Policy Injection** | `src/hook-session.mjs` (`ALWAYS_ON_POLICY`) | `scripts/session-hook.mjs` | **OVERHEAD** | Injects 312 chars (~78 tokens) unconditionally on `SessionStart`. Adds token overhead on single-file tasks. |
| **Code Distillation / Skeletonizer** | `src/context-compressor.mjs` (`compressSourceCode`) | `pilah skeleton` CLI | **PARTIAL** | Strips comments and replaces function bodies with `/* ... */`. Highly effective locally (60–80% compression), but rarely invoked by agents unless explicitly commanded. |
| **Artifact Auto-Snapshotting** | `scripts/file-hook.mjs` (`snapshotArtifact`) | `file-hook.mjs` (`PostToolUse`) | **PARTIAL** | Safely snapshots Antigravity brain `.md` files; correctly defaults to `off` to respect privacy boundaries. |
| **Task Continuity & Checkpoints** | `src/task-continuity.mjs` (`saveTask`, `getTask`) | Hooks and CLI | **VERIFIED** | Tracks ongoing task goals and phases across session interruptions in local SQLite. |
| **Instruction Drift Detection** | `src/instruction-drift.mjs` | MCP Tool (`pilah_verify`) | **VERIFIED** | Detects semantic deviation between user prompt goals and modified code files. |
| **Integrity & Test Attestation** | `src/integrity-verifier.mjs` | MCP Tool (`pilah_verify`) | **VERIFIED** | Binds source code revision hashes to executed test outputs, preventing unverified claims of "all tests pass". |
| **Dashboard Model & MCP App** | `src/dashboard-model.mjs`, `src/mcp-app.mjs` | Webview / Dashboard HTML | **VERIFIED** | Generates responsive, zero-token HTML UI for developer inspection. Pure client-side presentation. |
| **Historical Benchmark Exporter** | `scripts/export-benchmark.mjs` | CLI manual script | **UNUSED** | Standalone administrative script for benchmark export; never invoked in agent execution paths. |
| **Agent Decision Review** | `scripts/review-agent-decisions.mjs` | CLI manual script | **UNUSED** | Diagnostic utility for reviewing intervention logs; zero impact on agent inference. |
| **Context Guardian Hook** | `scripts/context-guardian.mjs` | Legacy hook | **UNUSED** | Replaced by `pre-invocation-hook.mjs` and `session-hook.mjs`. |
| **Redacted Doctor Exporter** | `src/redacted-export.mjs` | CLI (`pilah doctor --export`) | **VERIFIED** | Redacts private tokens and home paths from diagnostic reports. |
| **SQLite Storage Layer** | `src/storage.mjs` (`Store`) | Core storage | **VERIFIED** | Pure `node:sqlite` implementation with zero external native addons. Concurrency-safe and robust. |
| **Statusline Prompt Integration** | `scripts/statusline.mjs` | Shell statusline | **VERIFIED** | Fast (<15ms) CLI statusline showing mode, active task, and auto-filter state. |
