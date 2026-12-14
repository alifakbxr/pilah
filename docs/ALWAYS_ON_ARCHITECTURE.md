# PILAH Always-On Architecture Guide

**Version:** 1.5.0  

---

## Overview

PILAH operates as an **Always-On Engineering Harness** for Google Antigravity. Unlike passive tools that wait for an agent to manually call an endpoint, PILAH hooks directly into host lifecycle events (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `Stop`) to provide continuous, zero-LLM-cost assistance.

```text
  Host Lifecycle Event (SessionStart / PreToolUse / PostToolUse)
                                │
                                ▼
               Local Deterministic Fast-Path (<2ms)
     ┌──────────────────────────┴──────────────────────────┐
     ▼                                                     ▼
Simple / Routine Task                             Complex / High-Risk Task
• 0 LLM calls                                     • Scoped context graph (src/graph.mjs)
• Automatic Tee command filter                    • Checkpoint & compact continuity
• Path-guard authorization                        • Optional lazy MCP query
```

## Key Architectural Principles

1. **Zero-LLM-Cost Local Fast-Path:** Routine file reads, statusline updates, output filters, and path authorization run locally in Node.js (<2ms) without sending prompts or making model calls.
2. **Quota Resilience:** Fully operational offline even during `429 RESOURCE_EXHAUSTED` model quota exhaustion.
3. **Adaptive Execution Tiers:** Minimal, Standard, Complex, and High-Risk task tiers dynamically adjust context allocation and verification constraints.
