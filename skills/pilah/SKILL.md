---
name: pilah
description: Use PILAH for uncertain cross-file code changes.
---

# PILAH

Antigravity owns reasoning, edits, commands, permissions and workers; PILAH is read-first support.

## 0 calls → 1 scoped call → more only with new evidence

1. **0 calls:** trivial text, isolated edits and understood bugs. Inspect existing project code and use native tools; don't invoke PILAH just because the skill was mentioned.
2. **Cross-file uncertainty:** use one scoped pilah_context query for a specific symbol. All four tools are lazy-loaded: use /mcp to discover the exact server and tool names, then call call_mcp_tool with ServerName, ToolName and Arguments. Never assume aliases or invoke a guessed namespace. If unavailable, proceed natively and disclose.
   - **Batch:** batch_query is for 2–6 distinct, necessary symbols.
   - **Task plan:** action="plan" uses query and optional seed files. It ranks files/symbols and includes adaptive phases, approval gates and verification requirements; it is not proof of completion.
   - **Slices:** action="slices" accepts up to six queries like "src/foo.ts:10-30" and returns bounded, numbered, secret-redacted excerpts.
   - **Instructions:** instructions audits drift, duplicates, possible conflicts and quality gaps. Suggestions are proposals; PILAH never edits project rules.
3. **Debug:** reproduce first, read the full error, trace data flow and form a falsifiable hypothesis. Use 5 Whys for repeated, risky or unclear defects, not trivial work.
4. **Review:** pilah_verify(operation="review") gathers tracked changed lines, impact candidates, instruction quality and risk-test suggestions. It is context only, not an automated correctness verdict. Inspect untracked files natively.
5. **Verification:** use native tests and negative cases. pilah_verify(operation="plan") proposes Given/When/Then; an unexecuted plan stays not_tested. Persist only with persist_plan:true. Markdown auto-snapshots are **off** by default. Local PASS is not independent browser, security or production proof.
6. **Finish:** simplify after testing without weakening permissions, validation or error handling. Second call only after new evidence reveals a different unresolved question.
7. **Handoff:** report changed files, tests actually run, failures and remaining risks. For linked tasks with repeated reads, edits or errors, use pilah_evidence(operation="task_loop_check",id="<task-id>") as advisory feedback.

Read the cached schema for a tool before calling it; the host exposes lazy tool schemas on demand. Never invent MCP calls or claim a tool was used because this skill was read. Native workers require explicit approval and independent file ownership. No auto commands, workers, settings changes, forced compaction or token-savings claims.
