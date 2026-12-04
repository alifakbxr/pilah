---
name: pilah
description: Native-first code intelligence for cross-file dependencies, change impact, and evidence-scoped verification. Not for routine single-file edits.
---

# PILAH — Project Intelligence, Logic, Analysis & Handoffs

Antigravity executes and chooses native tools. PILAH is optional, read-first code intelligence, not a second agent.

## 0 calls → 1 scoped call → more only with new evidence

1. **0 calls:** trivial UI text, isolated edits, already-understood bugs. Inspect existing project code and edit with native tools; don't invoke PILAH just because the skill was mentioned.
2. **Scope:** before risky code, identify callers, affected tests, config, permission boundaries and available platform primitives. Prefer the smallest complete change.
3. **Cross-file uncertainty:** one eager `pilah_context` query for a specific symbol. Use `/mcp` to discover the actual server from /mcp (commonly `mcp_pilah_pilah_pilah_context`); never assume. For advanced impact, discover lazy `pilah_impact` schema and call exact `ServerName`, `ToolName` and `Arguments` via `call_mcp_tool`. Never invent MCP proof; if unavailable, proceed natively and disclose.
   **Batch:** use `batch_query` only for 2–6 distinct, necessary symbols. **Instruction audit:** use `instructions` only when project rules may be stale, duplicated or conflicting; it reports candidates and never edits them.
   **Task context plan:** use `action="plan"` for genuinely cross-file work; provide `task_description` and a realistic `budget_tokens`. It ranks files/symbols and explains graph evidence without returning whole source files. **Instruction quality:** `instructions` also reports heuristic quality gaps and proposed additions; it never edits project rules. **Adaptive workflow:** use `action="workflow"` for multi-step or risky work; provide `task_description` and explicit `task.complexity`, `task.risk`, `task.scope_known` and `task.requirements_clear` when known. It returns phases and approval gates, not proof that they were completed.
   **Truncated impact:** only when missing entries matter, follow `pagination.*.next_cursor` using `pilah_impact(cursor)`. Stop at null; never infer runtime proof.
4. **Debug:** reproduce the failure; form a falsifiable hypothesis. Apply 5 Whys only to repeated, risky or unclear defects, not trivial work.
5. **Review:** before high-risk handoff, use `pilah_verify(operation="review")` to gather the tracked diff, impact candidates, instruction-quality signals and risk-test suggestions. It is context only, not a review verdict; inspect untracked files and findings with native tools.
6. **Verification:** use native tests and real negative cases. `pilah_verify(operation="plan")` can propose Given/When/Then; an unexecuted plan stays `not_tested`. Only persist acceptance with `persist_plan:true`; Markdown auto-snapshots are **off** by default. Local PASS is not independent browser, security or production proof.
7. **Finish:** simplify after testing without weakening permissions or error handling. Second call only after new evidence reveals a different unresolved question.
8. **Handoff:** report code changes, tests actually run, failures and remaining risks. For linked tasks with repeated reads, edits or errors, run `pilah_evidence(operation="task_loop_check",id="<task-id>")`; treat findings as advisory. `pilah_evidence` is opt-in for meaningful recovery, not routine record keeping.

Use native Teamwork/subagents only with explicit permission and independent file ownership. No plugins, scans, auto-routing, forced compaction or unverified token-savings claims. Check actual tool traces when assessing PILAH adoption: reading this skill is **not** an MCP invocation.

**Compatibility:** legacy tool aliases and data remain supported. Public discovery exposes four PILAH operations.
