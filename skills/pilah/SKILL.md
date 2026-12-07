---
name: pilah
description: Use PILAH for cross-file dependency mapping and tracing, codebase context retrieval, impact analysis, blast-radius assessment, and uncertain multi-file refactoring. Gunakan untuk pemetaan dan penelusuran dependensi, analisis dampak perubahan lintas file, dan pencarian konteks kode sebelum refactor.
---

# PILAH

Antigravity owns reasoning, edits, commands, permissions and workers. PILAH is read-first support.

- **0 calls:** trivial text, isolated edits and understood bugs. Inspect existing project code and use native tools.
- **Cross-file uncertainty:** make one scoped `pilah_context` call for a specific symbol. All four tools are lazy-loaded: use `/mcp` to discover exact server and tool names, read the cached schema, then call `call_mcp_tool` with `ServerName`, `ToolName` and `Arguments`. Never guess aliases. If unavailable, proceed natively and disclose.
- **Context actions:** `batch_query` for 2–6 symbols; `plan` for ranked files and approval-gated phases; `slices` for up to six bounded path:line excerpts; `instructions` to audit instruction drift, explicit context tiers and instruction budgets. Optional YAML frontmatter `pilah_tier: always_on|task_specific|reference` declares a tier; missing metadata stays `unclassified`. Never infer host loading from a filename. The 40-line threshold is warning-only; do not truncate or auto-rewrite instructions.
- **Impact/review:** use `pilah_impact` for cross-file blast radius and `pilah_verify` for advisory review. Reproduce bugs first, trace the full error and form a falsifiable hypothesis. Use 5 Whys for repeated or risky defects.
- **Verify:** use native tests and negative cases. `pilah_verify(plan)` remains `not_tested` until evidence exists. Persist only with explicit `persist_plan:true`. Auto-snapshots are **off**. Local PASS is not independent browser, security or production proof.
- **Maker–Checker:** for material or high-risk multi-file work, the Maker owns implementation and reports changed files, actual tests, failures and risks. A separate Checker conversation reviews requirements, diff, tests and evidence without editing files. Findings must cite concrete paths, symbols or test evidence; zero findings is valid. The owner makes the final acceptance decision. This is workflow separation, not a security boundary; surgical scope is advisory, not a write sandbox.
- **Handoff:** keep progress concise and explicit. Use `pilah_evidence(task_loop_check)` only for repeated reads, edits or errors. Second call only after new evidence.

Never invent MCP calls or claim a tool was used because this Skill was read. No automatic commands, workers, permission changes, forced compaction or token-savings claims.
