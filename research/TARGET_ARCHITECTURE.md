# PILAH — Always-On Engineering Harness Target Architecture

**Date:** 2026-12-14  
**Version:** 1.5.0 / 2.0.0 Target Specification  

---

## 1. Architectural Philosophy: Always-On Local Deterministic Harness

PILAH transitions from a "Native-First" model (which relied on the AI agent voluntarily deciding to call PILAH MCP tools) to an **Always-On Engineering Harness**.

### Core Invariants:
1. **Always-On Installation & Monitoring:** Once installed and enabled as a plugin, PILAH hooks (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, `Stop`) run automatically on every turn.
2. **Zero-LLM-Cost Local Fast-Path:** Simple tasks, statusline rendering, output filtering, context deduplication, and path-guard checks execute via local Node.js deterministic logic in **<2ms**, consuming **0 tokens** and making **0 outbound network calls**.
3. **Adaptive Tier Execution:**
   - *Simple Tasks (Typo/Single File):* Hook interception + command Tee filter. 0 MCP calls. 0 extra tokens.
   - *Standard Tasks (Multi-File Feature):* Incremental code graph delta ([src/graph.mjs](file:///home/alifakbxr/Documents/pilah/src/graph.mjs)) + context slicing ([src/context-slices.mjs](file:///home/alifakbxr/Documents/pilah/src/context-slices.mjs)).
   - *Complex Tasks (Architecture/Refactor):* Task breakdown, checkpoint tracking ([src/compact-continuity.mjs](file:///home/alifakbxr/Documents/pilah/src/compact-continuity.mjs)), and subagent tax router.
   - *High-Risk Tasks (Security/Database):* Policy gate ([src/security.mjs](file:///home/alifakbxr/Documents/pilah/src/security.mjs)), blast-radius analysis (`pilah_impact`), and confirmation requirements.
4. **429 Quota Resilience:** Even when model quota is 0% (`RESOURCE_EXHAUSTED`), PILAH local statusline, CLI, and security tools remain 100% operational.

---

## 2. Multi-Host Adapter Topology

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   PILAH ALWAYS-ON CORE RUNTIME                         │
│  ┌──────────────────┐  ┌───────────────────┐  ┌─────────────────────┐  │
│  │ Event Engine     │  │ Context Intel     │  │ Task State Machine  │  │
│  └──────────────────┘  └───────────────────┘  └─────────────────────┘  │
│  ┌──────────────────┐  ┌───────────────────┐  ┌─────────────────────┐  │
│  │ Output Optimizer │  │ Incremental Graph │  │ Verification Engine │  │
│  └──────────────────┘  └───────────────────┘  └─────────────────────┘  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Unified Event Bus & State API
    ┌───────────────────────────────┼───────────────────────────────┐
    ▼                               ▼                               ▼
┌───────────────────────┐ ┌───────────────────────┐ ┌───────────────────────┐
│ Antigravity App/CLI   │ │ Official Extensions   │ │ ACP / External Agents │
│ (Plugin & Hooks.json) │ │ (VS Code, JetBrains)  │ │ (Claude Code, Codex)  │
└───────────────────────┘ └───────────────────────┘ └───────────────────────┘
```

---

## 3. Host Adapter Interfaces

1. **Antigravity App / CLI Adapter:**
   - Driven by `hooks.json` (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `Stop`).
   - Statusline via `scripts/statusline.mjs`.
2. **IDE Extension & ACP Adapter:**
   - Driven by `agy acp` stdio transport or IDE workspace hooks (`.agents/hooks.json`).
3. **Claude Code / Codex Adapters:**
   - Driven by `scripts/pilah.mjs` CLI router and standard JSON stdin/stdout pipes.
