# PILAH Bottleneck Analysis & Ranked Deficiencies

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Scope:** Identification, forensic proof, root cause, and remediation for every performance bottleneck in PILAH.

---

## 1. Ranked Bottlenecks Summary

| Rank | Bottleneck Name | Severity | Primary Impact | Potential Savings / Remediation |
| :---: | :--- | :---: | :--- | :--- |
| **#1** | **Dormant AutoFilter Default** | **CRITICAL** | Zero output compression out-of-the-box | 70–83% reduction on git/test commands when enabled |
| **#2** | **SessionStart Policy Tax** | **MEDIUM** | Injects 78 tokens on trivial tasks | Gate policy injection or streamline to <150 chars |
| **#3** | **PreInvocation Hook Latency** | **MEDIUM** | 50–60ms per turn synchronous overhead | Fast-path short-circuit without disk I/O |
| **#4** | **Static Schema Weight on Idle Sessions** | **LOW-MED** | 5,797 bytes schema cached in MCP client | Ensure minimal 4-tool profile remains strictly enforced |
| **#5** | **Synthetic `chars / 4` Benchmark Reporting** | **GOVERNANCE**| Misleading claims of provider token savings | Report byte deltas + actual provider tokens separately |

---

## 2. Deep-Dive Analysis

### Bottleneck #1: Dormant AutoFilter Default (The "Reality Gap")
- **File / Line:** `src/security.mjs:104-106`, `scripts/hook.mjs:401-403`.
- **Root Cause:**
  ```javascript
  // src/security.mjs
  export function getAutoFilterMode(){
    return readSettings().auto_filter===true;
  }
  ```
  In a fresh installation or default settings file, `auto_filter` is not defined (`undefined`), which evaluates strictly to `false`.
- **Runtime Consequence:**
  In `scripts/hook.mjs`:
  ```javascript
  export function maybeBuildAutoFilterOverwrite(payload){
    if(process.platform==='win32'||!getAutoFilterMode()||!getCompactMode())return null;
    ...
  ```
  Because `getAutoFilterMode()` returns `false`, `maybeBuildAutoFilterOverwrite` returns `null` for every command! The entire pipeline for capturing noisy command stdout/stderr via `filterToolOutput` was never triggered.
- **Empirical Evidence:**
  When `auto_filter` is toggled `on`:
  - `git status`: 894 bytes $\rightarrow$ 192 bytes (**78.5% compression**)
  - `node --test tests/core.test.mjs`: 4,078 bytes $\rightarrow$ 686 bytes (**83.2% compression**)
  - `git diff`: 2,262 bytes $\rightarrow$ 1,659 bytes (**26.7% compression**)
- **Remediation:**
  Document clearly in `pilah doctor` and user guides that `pilah autofilter on` is required to activate Layer B command wrapping, or make it default `on` when `compact` is enabled (subject to security review).

---

### Bottleneck #2: SessionStart Always-On Policy Overhead
- **File / Line:** `src/hook-session.mjs:9`, `scripts/hook.mjs:397`.
- **Root Cause:**
  `ALWAYS_ON_POLICY` injects 312 characters on every `SessionStart` when `getPilahMode() === 'always-on'`.
- **Runtime Consequence:**
  On simple queries (e.g. asking a syntax question or changing one line in a script), the model is charged ~78 input tokens. The agent adheres to "Native first; zero calls", meaning PILAH does not participate in the session, resulting in a net negative token balance.
- **Remediation:**
  Shorten `ALWAYS_ON_POLICY` to the minimal essential directive:
  `[PILAH Always-On] Native first (0 calls for simple edits). Scoped pilah_context/impact for cross-file risk. Evidence required for claims.` (145 chars, saving >50% of the injection overhead).

---

### Bottleneck #3: PreInvocation Hook Execution Latency
- **File / Line:** `scripts/pre-invocation-hook.mjs`, `src/skill-guidance.mjs:39-65`.
- **Root Cause:**
  Before each model generation turn, `pre-invocation-hook.mjs` spawns a Node.js process, loads ESM modules, checks workspace trust, and queries SQLite if present.
- **Runtime Consequence:**
  Adds 43–60ms of synchronous latency before every agent turn. While unnoticeable in high-latency model calls (which take 2–10 seconds), in rapid local CLI workflows it adds accumulative delay.
- **Remediation:**
  Trivial prompts (under 7 words without keywords) must exit before importing `Store` or opening files, reducing trivial turn latency to <15ms.

---

### Bottleneck #4: Static Schema Context on Idle Sessions
- **File / Line:** `schemas/mcp-tools.json`, `src/tools.mjs`.
- **Root Cause:**
  If an agent initializes MCP connections, all registered tool schemas are transmitted to the host. PILAH's full tool catalog was originally 13,703 bytes (~3,426 tokens).
- **Remediation:**
  The minimal tool profile (`PILAH_MCP_SCHEMA_PROFILE=minimal`) successfully reduced this to 4 tools (5,797 bytes / ~1,450 tokens). This must remain the strict default across all MCP configurations.
