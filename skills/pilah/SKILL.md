---
name: pilah
description: Use PILAH for uncertain cross-file code changes.
---

# PILAH

Antigravity owns reasoning, edits, commands, permissions and workers. PILAH is read-first support.

- **Skip PILAH** for trivial text, isolated edits and understood bugs. Use native tools.
- **Cross-file uncertainty:** make one scoped `pilah_context` call for a specific symbol. All four tools are lazy-loaded: use `/mcp` to discover exact server/tool names, read the cached schema, then call `call_mcp_tool` with `ServerName`, `ToolName` and `Arguments`. Never guess aliases.
- **Context actions:** `batch_query` for 2–6 necessary symbols; `plan` for ranked files and approval-gated phases; `slices` for up to six bounded path:line excerpts; `instructions` to audit instruction drift. These are read-only proposals, not proof of completion.
- **Debug/review:** reproduce first, trace the full error and form a falsifiable hypothesis. Use 5 Whys for repeated or risky defects. `pilah_verify(review)` is advisory; inspect untracked files natively.
- **Verify:** use native tests and negative cases. Plans remain `not_tested` until evidence exists. Persist only with explicit `persist_plan:true`. Local PASS is not independent browser, security or production proof.
- **Handoff:** report changed files, actual tests, failures and remaining risks. Use `pilah_evidence(task_loop_check)` only for repeated reads, edits or errors.

Never invent MCP calls or claim a tool was used because this Skill was read. No automatic commands, workers, permission changes, forced compaction or token-savings claims.