# PILAH 1.5.0 — Community Problem Map

**Date:** 2026-12-14  
**Target:** Ecosystem-wide AI Agent & Antigravity Community Pain Points  

---

## 1. Primary Community Issues & Empirical Evidence

### A. Quota Exhaustion & Excessive Token Ingestion
- **Evidence:** 
  - **Gemini CLI Issue #22141:** "Gemini CLI becomes extremely slow / stuck during small code-edit tasks (agent loop + model response delays)." (219 comments, 165 reactions).
  - **Codex CLI Issue #28879:** "Codex rate-limit cost per token jumped ~10-20x... draining 5h budget in 2-3 prompts." (211 comments, 556 reactions).
  - **Live Antigravity Quota Telemetry (2026-12-14):** `Gemini Models Weekly Limit Remaining 0%` causing `RESOURCE_EXHAUSTED (code 429)`.
- **Root Cause:** AI coding agent harnesses ingest uncompressed tool outputs (`npm test`, `git log`, verbose build outputs), re-read unchanged files repeatedly, and inject static prompt context on every invocation.

### B. Destructive Actions & Lack of Safety Gates
- **Evidence:**
  - **Gemini CLI Issue #26856:** "AI disobeyed me completely lied and has now cost me 300 dollars worth of work... 10,000s of files deleted." (48 comments, 170 reactions).
  - **Codex CLI Issue #59060:** "Told to reboot a server, it destroyed systemd, destroyed containers, ran random scripts, cost me $10,000+." (440 comments, 3,489 reactions).
- **Root Cause:** Agents executing un-sanitized shell commands or recursive file operations without blast-radius analysis, path-guard authorization, or destructive action confirmation gates.

### C. Repetitive Tool-Call Loops & Agent Stalls
- **Evidence:**
  - **Claude Code Issue #3382:** "Claude says 'You're absolutely right!' about everything" without making edits (179 comments, 1,373 reactions).
  - **Gemini CLI Issue #4666:** "Introduce a Plan Mode to plan complex code changes by blocking the use of write tools" (46 comments, 204 reactions).
- **Root Cause:** Lack of deterministic loop detection and stuck-state detection in agent harnesses, allowing agents to repeat identical tool calls or spend turns in agreeable monologues.

### D. Context Amnesia Post-Compact
- **Evidence:**
  - **Codex CLI Issue #9203:** "Please make /undo back" post-compact (106 comments, 563 reactions).
  - **Claude Code Issue #42796:** "Claude Code unusable for complex engineering tasks with Feb updates" due to context degradation.
- **Root Cause:** Host context compaction truncates conversation history, wiping active task goals, modified files, and checkpoint state.
