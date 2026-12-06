---
name: pilah
description: Use PILAH for cross-file dependency mapping and tracing, codebase context retrieval, impact analysis, blast-radius assessment, and uncertain multi-file refactoring. Gunakan untuk pemetaan dan penelusuran dependensi, analisis dampak perubahan lintas file, dan pencarian konteks kode sebelum refactor.
---

# PILAH

Antigravity owns reasoning, edits, commands, permissions and workers. PILAH is read-first support.

- **0 calls:** trivial text, isolated edits and understood bugs. Inspect existing project code and use native tools.
- **Cross-file uncertainty:** make one scoped \`pilah_context\` call for a specific symbol. All four tools are lazy-loaded: use \`/mcp\` to discover exact server and tool names, read the cached schema, then call \`call_mcp_tool\` with \`ServerName\`, \`ToolName\` and \`Arguments\`. Never guess aliases. If unavailable, proceed natively and disclose.
- **Context actions:** \`batch_query\` for 2–6 symbols; \`plan\` for ranked files and approval-gated phases; \`slices\` for up to six bounded path:line excerpts; \`instructions\` to audit instruction drift.
- **Impact/review:** use \`pilah_impact\` for cross-file blast radius and \`pilah_verify\` for advisory review. Reproduce bugs first, trace the full error and form a falsifiable hypothesis. Use 5 Whys for repeated or risky defects.
- **Verify:** use native tests and negative cases. \`pilah_verify(plan)\` remains \`not_tested\` until evidence exists. Persist only with explicit \`persist_plan:true\`. Auto-snapshots are **off**. Local PASS is not independent browser, security or production proof.
- **Handoff:** report changed files, actual tests, failures and remaining risks. Use \`pilah_evidence(task_loop_check)\` only for repeated reads, edits or errors. Second call only after new evidence.

Never invent MCP calls or claim a tool was used because this Skill was read. No automatic commands, workers, permission changes, forced compaction or token-savings claims.
