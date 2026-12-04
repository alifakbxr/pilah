# PILAH engineering method — research and adaptation

PILAH means **Project Intelligence, Logic, Analysis & Handoffs**. Its mission is to reduce unnecessary code and context while preserving correctness. It is an original, small implementation of general engineering principles, not an installation or fork of another agent plugin.

## Research-based choices

| Source | Reusable principle | PILAH behavior | Avoid |
| --- | --- | --- | --- |
| [Ponytail](https://github.com/DietrichGebert/ponytail) | Decide whether to write any code; reuse existing, native or installed primitives first; guard risky work | Minimum complete diff and targeted regression test | Copying its plugin, entire prompt or unverified benchmark savings |
| [Taylor Otwell — Tuple interview](https://podcast.tuple.app/episodes/taylor-otwell-creator-of-laravel/transcript) | Minimal code **that solves the task well**, opinionated/conventional APIs and maintainable backward compatibility | Prefer project conventions; no speculative abstraction; preserve security | Counting lines as the only metric |
| [Claude Code code-simplifier](https://claude.com/plugins/code-simplifier) | Review only changed code for simplification without behavior changes | Scoped, post-test cleanup | Mandatory extra agent for each trivial edit |
| [Superpowers](https://github.com/obra/superpowers) | Reproduce/root-cause/test first; RED-GREEN-REFACTOR and reviewed handoffs for hard changes | Adaptive evidence-based RCA and meaningful regression checks | Ritualistic workflows or forced TDD for copy changes |
| [Claude Code feature architecture](https://claude.com/resources/articles/steering-claude-code-skills-hooks-rules-subagents-and-more) | Rules always-on, skills on demand, deterministic hooks only when justified, subagents for isolated work | Tiny rule, one on-demand skill, four tools, opt-in workers | Importing Claude-only agent/team commands into Antigravity |
| [Antigravity plugin docs](https://antigravity.google/docs/build-plugins) | Native first, skills loaded on demand, plugin hook/MCP specs, runtime support | Use actual Antigravity plugin manifest, `skills/pilah`, `mcp_config.json` and permission policy | Assuming Claude's hook schemas are interchangeable |

## Approved reference adoption — v1.3 upgrade track

These references are design inputs, not dependencies or code to vendor wholesale.
The adoption rule is to reuse the smallest transferable engineering principle
while preserving Antigravity as the executor.

| Approved reference | Transferable practice | PILAH adoption | Explicit boundary |
| --- | --- | --- | --- |
| [agy-fast](https://github.com/INK-Q/agy-fast) | Local MCP lifecycle smoke checks, optional schema compatibility, one bounded session snapshot, batch-oriented tool use, measurable before/after behavior | Add a local stdio contract probe, opt-in minimal schema projection and bounded batch symbol retrieval; retain existing revision/task snapshots and benchmark harness | No client patching, no hidden auto-approval, no bulk edit/test execution, no quota claims from estimates |
| [Superpowers](https://github.com/obra/superpowers) | Reproduce first, state a falsifiable hypothesis, RED-GREEN-REFACTOR, verify before completion and hand off with evidence | Keep RCA and completion contracts evidence-bound; strengthen regression tests for compatibility changes | No mandatory multi-step ceremony for trivial edits and no autonomous agent execution |
| [Anthropic plugin-dev](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/plugin-dev) | Plugin manifests, narrow tool surfaces, progressive disclosure and lifecycle validation | Keep four MCP tools, lazy advanced operations, explicit eager entrypoint and local diagnostics | Claude plugin schemas and lifecycle are not Antigravity schemas |
| [Anthropic code-review](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-review) | Prioritize actionable defects, separate severity from confidence, require concrete evidence | Preserve scoped risk guidance and revision-bound verification; report uncertainty instead of speculative findings | No forced reviewer subagent or ungrounded confidence percentages |
| [CLAUDE.md Management](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-md-management) | Detect stale, conflicting or duplicated project instructions | Add a read-only bounded instruction inventory with fingerprints, Git worktree drift, exact duplicates and narrow polarity-conflict candidates | Do not write or rewrite user project rules automatically |
| [Feature Dev](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/feature-dev) | Adaptive discovery, architecture understanding, implementation planning and review | Reuse the existing capability router, graph, acceptance plan and native-first workflow | Do not create a parallel planner or call subagents automatically |
| [Serena](https://github.com/oraios/serena) | Symbol-aware retrieval and semantic navigation instead of whole-file context dumps | Reuse PILAH's local graph/symbol index; investigate an adapter only when it improves supported-language accuracy | No mandatory language server, embeddings service or runtime dependency |

### Current implementation boundary

The first compatibility tranche adds a local MCP initialize/tools-list probe and
an opt-in minimal JSON Schema profile. It diagnoses the local server contract
without claiming that Antigravity's live registry exposes the same tools.

The v1.2.0 baseline already contains revision-pinned task continuity, selective
context snapshots, activity-based loop signals, falsifiable RCA, typed
acceptance criteria, Skill metadata discovery, deterministic routing and a
matched-capture evaluator. These are audited and reused rather than duplicated.

## Claude Code versus Google Antigravity (Nov 2026)

| Dimension | Claude Code | Antigravity | PILAH decision |
| --- | --- | --- | --- |
| Main workflow | Terminal/IDE coding agent; strong git/CLI workflow | IDE/App/CLI with native agent, subagents, browser and plugin ecosystem | Keep Antigravity as executor |
| Persistent guidance | `CLAUDE.md`, rules, on-demand skills | Rules `AGENTS.md`, on-demand skills, native plugin bundles | Keep always-on guidance under one short paragraph |
| MCP and hooks | Broad tool/hook/plugin integration | MCP, plugin hooks, rules and agents with different schemas | Use native Antigravity contracts; no Claude emulation |
| Parallel agents | Subagents and agent teams available with host controls | Native subagents and workflow/orchestration host features | Opt-in, only independent tasks, no extra orchestrator |
| Verification | Native terminal, tests, web/browser integrations | Native terminal, browser and IDE acceptance | Treat local tests as local, not independent app proof |
| Context and cost | Usage varies by model/tool and workflows | Usage varies by model/tier and host context | Never claim PILAH token reductions without matched observed trials |

**What not to port:** Claude plugin installation syntax, Claude-only `CLAUDE.md` discovery assumptions, autonomous review subagents on every edit, model-based hooks running on every invocation, or another 10–20 skills. Adding them would increase maintenance and risk rather than simplify PILAH.

## Smallest complete change — decision procedure

1. Inspect goal, existing implementation, callers and authorized workspace.
2. Choose **delete/skip → reuse → platform primitive → installed code → minimum new code**.
3. Preserve external contracts, test coverage and boundary checks.
4. For significant risk, reproduce failure and run the smallest discriminating test before fixing. Re-test the exact affected behavior.
5. If still uncertain, make one precise PILAH MCP call. Do not automatically chain tools.
6. Finish with a concise proof ledger: changed, verified, not verified, known limits.

## Further 2026 harness research: what PILAH adopts

The following sources inform **design decisions**; none proves a percent improvement for PILAH or authorizes automatic modifications.

| Evidence | Finding and scope | PILAH decision |
| --- | --- | --- |
| [Anthropic Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills) | On-demand filesystem-backed skills use progressive disclosure | Keep one short skill with links to references, no mandatory library of agent personas |
| [Empirical harness study](https://arxiv.org/abs/2609.20804), [minimal harness comparison](https://arxiv.org/abs/2609.40303) | Bash-capable models can be effective with minimal action surfaces; task/model changes may reverse the result | Permit native short scripts, do not remove the scoped four MCP operations without matched A/B tests |
| [MCP specification changelog, July 2026](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/changelog.mdx) | OAuth applies to relevant HTTP servers; sampling and observability semantics have changed across protocol revisions | Keep local stdio MCP and workspace trust. No remote OAuth gateway, remote sampling, OTel exporter or daemon until an actual requirement exists |
| [GEPA optimize_anything](https://arxiv.org/abs/2605.19633) | A benchmark-specific ARC-AGI setup reports Gemini Flash rising from 32.5% to 89.5% through optimized architecture | Use offline human-reviewed instruction ablation with frozen regression tasks, never autonomous production prompt rewrites |
| [LinkedIn knowledge-graph RAG research](https://arxiv.org/abs/2404.17723) | One deployed support-workflow study reports a 28.6% median ticket resolution-time reduction | Reuse PILAH's local static graph; do not introduce a vector DB, PageRank service or persistent user-profile scoring by default |
| [Revolut self-hosting case report](https://www.theregister.com/ai-and-ml/2026/11/03/british-fintech-revolut-slashes-ai-coding-costs-10x-by-cutting-out-claude-and-going-self-hosted/) | Revolut reports ~90% lower inference expense from a **large self-hosted model/GPU setup**, not a validated plugin optimization | Do not copy infrastructure economics to a local Antigravity plugin |
| [Antigravity overview](https://antigravity.google/docs/overview) | Host has its own subagents, schedules, tools and verification | Rely on host-native opt-in capabilities; do not create sidecars or a second orchestration runtime |

**Unverified or non-portable:** a universal 2× Bash/MCP ratio, a generic 1M→60k-token code-mode effect, >90% cache hit rate in PILAH, 3× GraphRAG accuracy across codebases, and Humanity's Last Exam gains from reflective memory. These are specific studies, demonstrations, or not independently reproduced here. They are **not acceptance criteria or marketing claims**.

### Lean evaluation loop

1. Fix a representative source snapshot, evaluation rubric, security negatives and success definition.
2. Compare native Antigravity and PILAH at matched model, effort, permissions and hardware; counterbalance run order.
3. Measure official model tokens where available, wall time, tool failures, successful task completion and **cost per independently accepted task**. Missing provider usage stays `unknown`.
4. Make a single versioned change to the skill or tool surface; rerun the same suite plus unseen holdout tasks.
5. Reject regression, misleading green tests, invented provenance and lower-cost failures. Require review before merging. **No automatic self-improvement daemon.**

See [CI and evaluation](CI_EFFICIENCY.md) and [unverified live acceptance](MAIN_VALIDATION_BACKLOG.md).

## Brand and compatibility status

The public plugin, skill, MCP server and primary CLI identity are **PILAH**. Its four default tools are `pilah_context`, `pilah_impact`, `pilah_verify` and `pilah_evidence`. Previous tool and CLI aliases remain recognized internally; pre-existing environment settings and local databases are deliberately **not renamed**, so users do not lose their project data. Use [tool definitions](../src/tools.mjs) for exact compatibility symbols rather than inventing configuration names.

The repository has not yet been renamed in GitHub settings, and `@aliip/pilah` is only a package manifest identifier until registry publication is confirmed. Live installed Antigravity, independent F01–F18 acceptance and measured Native-versus-PILAH token benefits remain outstanding in the [validation backlog](MAIN_VALIDATION_BACKLOG.md).
