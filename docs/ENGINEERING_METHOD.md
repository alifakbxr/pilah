# PILAH engineering workflow

PILAH supports a disciplined, evidence-scoped engineering cycle while leaving execution, permissions and final decisions with Google Antigravity.

## Operating principles

1. **Use the smallest sufficient surface.** Routine, isolated work stays native-only. Invoke PILAH when cross-file uncertainty, risk, verification scope or task continuity materially benefits from structured evidence.
2. **Understand before changing.** Identify entry points, neighboring implementations, callers, dependencies, configuration, project instructions and existing tests.
3. **Retrieve selectively.** Prefer symbol outlines, bounded line ranges and graph-ranked file selection over whole-repository dumps. Every selected item should have an explainable reason.
4. **Plan to the actual risk.** Simple tasks use a short path. Multi-file, ambiguous or sensitive work receives discovery, exploration, design, a testable plan, implementation, review, verification and handoff gates.
5. **Debug from evidence.** Reproduce the failure, inspect the complete error, trace the data flow, compare a working path and state a falsifiable hypothesis before changing code.
6. **Test behavior, not implementation shape.** For behavior changes, establish the expected failing case first, make the smallest correction, verify the failure changes for the intended reason, and keep the full relevant suite green.
7. **Review the change, not the entire universe.** Focus on changed lines, affected call paths, project rules, security boundaries, regressions and missing tests. Distinguish confirmed defects from candidates.
8. **Verify before claiming completion.** Use fresh commands and named results. A plan is not execution; a local report is not independent acceptance; stale evidence cannot establish current correctness.
9. **Learn without silently rewriting policy.** Audit instruction quality and drift, capture useful task decisions, and present proposed updates as reviewable changes. Never rewrite project rules without approval.
10. **Preserve host authority.** PILAH does not launch workers, execute project commands, edit application files, change permissions, switch models or auto-compact a session.

## Adaptive task lifecycle

| Phase | Purpose | Completion evidence |
| --- | --- | --- |
| Discovery | Resolve expected outcome, constraints and acceptance conditions | Confirmed requirements |
| Exploration | Trace entry points, dependencies, conventions and tests | Source paths, symbols and graph relations |
| Design | Choose an approach consistent with existing architecture | Interfaces, data flow, trade-offs and risks |
| Planning | Split work into small, independently testable tasks | Exact files, acceptance criteria and checks |
| Implementation | Make minimal incremental changes | Focused source diff and regression tests |
| Review | Inspect changed lines for correctness, security and rule compliance | Findings with locations and supporting evidence |
| Verification | Run fresh checks and negative paths | Commands, exit codes, named results and current revision |
| Handoff | Report actual outcomes and unresolved risks | Diff, verification ledger and next safe action |

Phases are conditional. A trivial, fully scoped edit does not need a full design ceremony. A sensitive or ambiguous change must not skip discovery, review or verification.

## Context selection contract

pilah_context action=plan accepts a task description in query and optional seed paths. It ranks indexed files and symbols using lexical matches, explicit seeds, direct import relationships, candidate tests and bounded dependency PageRank. Each relationship retains its evidence basis and state.

The result contains selected files, approximate symbol line windows, deferred candidates, graph evidence and explicit uncertainty. For explicit excerpts, pilah_context action=slices accepts up to six relative path:start-end ranges and returns numbered, secret-redacted lines under per-file and aggregate limits. It does not return entire source files or claim compiler-resolved semantics. The token estimate is a planning heuristic, not tokenizer output, provider usage or measured savings.

## Instruction quality contract

pilah_context action=instructions inventories supported instruction files, fingerprints revisions, identifies duplicate and possible conflicting directives, and scores quality signals such as commands, architecture clarity, gotchas, conciseness, currency and actionability.

Scores and conflict findings are heuristics. Suggested additions are proposals, not instructions to apply. PILAH never edits, merges or deletes project rules automatically. A clean result is not proof that all instruction files were found or are correct.

## Review and verification contract

Review output must distinguish:
- confirmed defects with direct evidence;
- high-confidence risks that still need a reproducer;
- heuristic impact and test candidates;
- unknown or untested behavior.

A finding should identify the changed location, explain the failure mechanism, cite the relevant project rule or invariant, and describe a discriminating check. Do not report pre-existing issues as regressions introduced by the current change.

Unverified results remain pending and cannot be described as complete.

Verification records must remain bound to the source revision and the exact test evidence. Missing, skipped, stale, incomplete or unattested results remain unresolved. No score, plan, screenshot, local artifact or agent handoff can silently promote itself into independent release proof.

## Lean evaluation loop

Keep project instructions concise and useful. Preserve environment settings and local databases unless an explicit, reviewed migration requires a change. Treat every proposed rule update as a diff for human review.

## Measurement and evaluation

PILAH improvements are evaluated with matched tasks and the same model, host, project snapshot, permissions and task acceptance criteria.

Measure separately:
- retrieval: precision, recall, reciprocal rank, and whether required files are found within the context budget;
- workflow: task success, regressions, unnecessary phases and missed approval gates;
- verification: false completion claims, stale evidence and negative-path coverage;
- efficiency: model turns, tool calls, response bytes, elapsed time and official usage counters when available;
- reliability: host discovery, schema acceptance, hook behavior and cross-platform results.

Do not infer provider savings from source-size estimates, local token heuristics or unrelated sessions. Report sample size, variance, failures and limitations alongside every benchmark result.
