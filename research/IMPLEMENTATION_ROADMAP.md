# PILAH 1.5.0 / 2.0.0 — Implementation Roadmap

**Date:** 2026-12-14  

---

## Phased Implementation Schedule

### Phase 0: Security, Correctness & Baseline Verification (`VERIFIED`)
- [x] Strict workspace authorization (`requireAuthorizedWorkspace`) and path traversal protection.
- [x] Secret redaction (`redact`) for API keys, private keys, and OAuth tokens.
- [x] Dual-era MCP stdio protocol compatibility (`2026-07-28` + legacy `2024-10-07`..`2025-11-25`).
- [x] Full test suite pass (`629/629` tests green) and strict plugin validation (`agy plugin validate --strict`).

### Phase 1: Always-On Core & Event Lifecycle (`VERIFIED`)
- [x] Local deterministic fast-path (<2ms execution, 0 model calls).
- [x] Layer A–E token optimization engine (semantic instruction compression, output reducers, context deduplication, subagent tax router, compact continuity).
- [x] Native CLI statusline rendering (`[PILAH] 🟢 Enabled`).
- [x] OpenHands-style 5-pattern loop detector (`detectToolCallLoop`).

### Phase 2: Cross-Host Adapters & Observability (`IN_PROGRESS`)
- [x] Antigravity App & CLI plugin packaging (`plugin.json`, `hooks.json`).
- [x] Multi-format CLI execution (`pilah inspect`, `skeleton --distill`, `filter --mask-history`, `managed-agent`).
- [ ] Extended ACP / OpenCode adapter bindings.

### Phase 3: Advanced Experimentation & Continuous Optimization (`PLANNED`)
- [ ] Multi-agent workspace conflict resolution.
- [ ] Cross-repository context graph synchronization.
