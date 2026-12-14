# PILAH 1.5.0 — Architecture Gap Analysis

**Date:** 2026-12-14  
**Target:** Current Baseline (`feat/v1.5.0-enhancements`) vs Target Always-On Harness  

---

| Feature / Domain | Current Implementation | Target Always-On Architecture | Gap & Action Plan |
|---|---|---|---|
| **Activation Model** | Agent-voluntary MCP calls ("Native-First"). | Always-on hook interception + local deterministic fast-path. | **Bridged:** Hooks intercept `run_command`, `read_file`, `write_file` automatically on every turn. |
| **Output Compression** | Manual CLI filter or `PreToolUse` command wrapping. | Automatic Tee output store (`0o600`) + circular 50-file retention. | **Bridged:** [src/output-filter.mjs](file:///home/alifakbxr/Documents/pilah/src/output-filter.mjs) handles 74.8%–95.7% token reduction. |
| **Loop Guard** | Telemetry loop warning logs. | OpenHands-style 5-pattern deterministic loop detector. | **Bridged:** `detectToolCallLoop` in [src/efficiency-engine.mjs](file:///home/alifakbxr/Documents/pilah/src/efficiency-engine.mjs). |
| **Compact Continuity** | Manual `pilah_evidence` checkpoint. | Automatic 3-tier state distillation & post-compact verification. | **Bridged:** [src/compact-continuity.mjs](file:///home/alifakbxr/Documents/pilah/src/compact-continuity.mjs) & `verifyPostCompactState`. |
| **Multi-Host Adapters** | Antigravity App / CLI plugin. | Extended ACP / IDE / External CLI adapters. | **In Progress:** `scripts/pilah.mjs` supports CLI pipe interface for external agent harnesses. |
| **Self-Audit Visibility** | Basic status reporting. | `NO_RUNTIME_ACTIVITY` vs `AVAILABLE_NOT_USED` explicit states. | **Bridged:** [src/hook-status.mjs](file:///home/alifakbxr/Documents/pilah/src/hook-status.mjs) & [scripts/statusline.mjs](file:///home/alifakbxr/Documents/pilah/scripts/statusline.mjs). |
