# PILAH 1.5.0 — External Reference Architecture Research

**Date:** 2026-12-14  
**Target:** PILAH Always-On Engineering Harness  

---

## 1. Deep Dive: Pi Mono (`badlogic/pi-mono`)

**Repository:** https://github.com/badlogic/pi-mono  
**License:** MIT License  
**Stack:** TypeScript, Bun / Node.js monorepo (`packages/agent`, `ai`, `coding-agent`, `durable`, `mcp`, `schema`, `telemetry`, `tui`)  

### Key Architectural Findings & Source Inspection
1. **Minimal Coding-Agent Harness Architecture ([packages/coding-agent/src/core/](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/pi-mono/packages/coding-agent/src/core)):**
   - Pi divides agent orchestration into lightweight decoupled packages (`@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent`).
   - `AgentSession` manages turn execution, tool resolution, and session state serialization.
2. **Event Engine & Extension Lifecycle ([packages/coding-agent/src/core/extensions/types.ts](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/pi-mono/packages/coding-agent/src/core/extensions/types.ts)):**
   - Pi exposes typed extension event hooks: `SessionEvent`, `BeforeAgentStartEvent`, `InputEventResult`, `ToolCallEvent`, `ToolResultEvent`, `TurnEndEventResult`, `BeforeProviderRequestEventResult`, `UserBashEventResult`.
   - Dynamic extension loading via Jiti static loader allows safe extension discovery without heavy compilation.
3. **Stdout Takeover Guard ([packages/coding-agent/src/core/output-guard.ts](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/pi-mono/packages/coding-agent/src/core/output-guard.ts)):**
   - Intercepts `process.stdout.write` and redirects raw diagnostic logs to `process.stderr` during JSON/RPC mode, keeping standard output 100% clean for JSONL parsers.
4. **Micro-Compaction & State Recovery ([packages/coding-agent/src/core/compaction/](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/pi-mono/packages/coding-agent/src/core/compaction)):**
   - Micro-compaction summarizes older conversation turns and branch histories without losing tool outputs or active goal pointers.

---

## 2. Deep Dive: OpenHands Software Agent SDK (`OpenHands/software-agent-sdk`)

**Repository:** https://github.com/OpenHands/software-agent-sdk  
**License:** MIT License  
**Stack:** Python monorepo workspace (`openhands-sdk`, `openhands-tools`, `openhands-workspace`, `openhands-agent-server`)  

### Key Architectural Findings & Source Inspection
1. **Agent Client Protocol (ACP) Adapter ([openhands/sdk/agent/acp_agent.py](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/software-agent-sdk/openhands-sdk/openhands/sdk/agent/acp_agent.py)):**
   - `ACPAgent` delegates execution to an external ACP server (Claude Code, Gemini CLI, etc.). Maps 1 remote assistant turn to 1 SDK step and handles bidirectional MCP connection requests (`ConnectMcpResponse`, `PromptResponse`).
2. **Deterministic Stuck Detector ([openhands/sdk/conversation/stuck_detector.py](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/software-agent-sdk/openhands-sdk/openhands/sdk/conversation/stuck_detector.py)):**
   - Scans active conversation events for 5 stuck patterns: (1) action-observation loop, (2) action-error loop, (3) agent monologue, (4) alternating pattern, (5) context window errors. Emits nudge events before marking conversation `STUCK`.
3. **Security Risk Analyzer & Confirmation Policy ([openhands/sdk/security/analyzer.py](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/refs/software-agent-sdk/openhands-sdk/openhands/sdk/security/analyzer.py)):**
   - Evaluates risk levels (`HIGH`, `MEDIUM`, `LOW`, `UNKNOWN`) for `ActionEvent` objects before execution. High-risk actions force user confirmation.

---

## 3. Supplementary Ecosystem References

1. **RTK (https://github.com/rtk-ai/rtk):** Command-aware CLI filters (`rtk filter`) and raw Tee recovery store (`$RTK_DATA_DIR/raw_output/`).
2. **Caveman (https://github.com/juliusbrussee/caveman):** Ultra-compact communication modes and semantic instruction compression.
3. **AGY Fast (https://github.com/INK-Q/agy-fast):** High-speed local repository indexing and context graph caching.
