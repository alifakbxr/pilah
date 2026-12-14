# PILAH 1.5.0 — MCP vs CLI vs Skills/Hooks vs Hybrid Benchmark

**Date:** 2026-12-14  
**Target:** Empirical Analysis of Agent Integration Arms  

---

## 1. Comparative Matrix Across 4 Implementation Arms

| Metric / Dimension | Arm A: MCP-Only | Arm B: CLI-Only | Arm C: Skills/Hooks + CLI | Arm D: Hybrid PILAH (Always-On Core) |
|---|---|---|---|---|
| **Static Schema Overhead** | 5,582 bytes (compact) | **0 bytes** | 2,573 bytes (`SKILL.md`) | 5,582 bytes (lazy MCP, loaded on demand) |
| **Execution Path** | `call_mcp_tool` stdio RPC | `run_command` CLI binary | `PreToolUse` hook + CLI | Local deterministic hooks + lazy MCP + CLI |
| **Local Latency** | ~1.04s | **<15ms** | **<2ms (hook)** + <15ms | **<2ms (hook fast-path)** |
| **Model Invocations Required** | 1 turn | 1 turn | 0 turns (hook) + 1 turn | **0 turns for local lifecycle & statusline** |
| **Behavior During 429 Quota Exceeded** | Fails (host model blocked) | Fails if model invoked | **Executes locally (100% operational)** | **Executes locally (100% operational)** |
| **Output Compression** | Pre-formatted JSON payload | Pipeable text / JSON | Automated Tee compression | Automated Tee compression + raw recovery |
| **Verification & Safety** | Advisory tool response | Advisory CLI response | PreToolUse hard block / allow | PreToolUse path guard & confirmation policy |

---

## 2. Key Empirical Findings

1. **MCP Schema Cost vs Utility:**
   - Eager MCP tool declarations add ~1,000–3,000 tokens per turn to the context window.
   - PILAH's compact lazy-loaded MCP schema (`5,582` bytes total across 4 tools) reduces this footprint by **59.2%** compared to verbose un-minified schemas.
2. **CLI & Hook Fast-Path Speed:**
   - Local hook interception (`PreToolUse`, `PostToolUse`) executes in **<2ms** on Node.js.
   - CLI execution (`node scripts/pilah.mjs`) completes in **<15ms**, requiring **zero model calls**.
3. **Quota Resilience (The Always-On Advantage):**
   - When Google Antigravity model quota is exhausted (`0% Weekly Limit Remaining` / `429 RESOURCE_EXHAUSTED`), MCP tools and LLM invocations cannot execute.
   - Arm D (Hybrid PILAH) continues to execute statusline rendering, output filtering, raw output Tee recovery, path-guard verification, and task state recording locally with **zero network requests** and **zero model calls**.
