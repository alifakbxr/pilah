# Changelog

All notable PILAH source changes are documented here. Versions in this file describe source manifests; a version bump or Git merge alone does **not** establish a published package, installed-host validation, or independent release approval.

## [1.4.0] - 2026-12-08

### Added & Improved

- **`O(|changed|)` incremental graph indexing (`src/scanner.mjs`, `src/storage.mjs`, `src/engine.mjs`):** Single-file edits now parse only modified files via `extractFileGraphDelta()` and patch affected SQLite rows via `persistIncrementalSnapshot()`, cutting median single-file sync latency on a 301-file fixture from `69.82 ms` to `11.90 ms` (`5.87×` faster) while falling back automatically to full rebuilds on file additions, deletions, or alias config changes.
- **Exact `direct_importers` & hybrid `batch_query` (`src/graph.mjs`, `src/engine.mjs`):**
  - `pilah_impact` now returns exact depth-1 `IMPORTS` edges grouped per changed file (`direct_importers`), eliminating unnecessary follow-up file reads on cross-file importer queries.
  - `pilah_context(action="query" | "batch_query")` now attaches bounded 1-line symbol `signature` snippets and falls back to safe, bounded indexed-file `text_matches` for non-declaration identifiers.
- **Native tool output compressor (`src/output-filter.mjs`, `scripts/pilah.mjs`):** Zero-dependency `pilah filter` command for `git_status`, `git_diff`, check logs, build logs, and search output with head-tail folding, deduplication, and `100%` error/stack-trace preservation (`-97.5%` noise chars in `2.08 ms` on a 201-line fixture).
- **Adaptive optimization strategy (`src/adaptive-strategy.mjs`, `src/engine.mjs`):** `pilah_context(action="plan")` now computes a tier (`small` | `medium` | `large` | `high_risk`), role topology, and recommended context budget from repository size, affected files, complexity, and risk with zero bytes added to `tools/list`.
- **4-layer agent integrity verifier (`src/integrity-verifier.mjs`, `scripts/pilah.mjs`):** Separates Layer 1 deterministic telemetry, Layer 2 complexity-calibrated behavioral drift, Layer 3 isolated optional local-only analysis boundary, and Layer 4 provenance-backed verdicts (`VERIFIED`, `NEEDS_REVIEW`, `INCOMPLETE`, `BLOCKED`, `FAILED`) via `task_loop_check` and `pilah integrity`.
- **Reversible extension host (`src/extension-host.mjs`):** Lightweight manifest-validated, permission-scoped, error-isolated registry (`register`/`dispose`) for optional filters, analyzers, enrichers, and hook observers.
- **Fast-path hooks & latest Antigravity compatibility (`src/hook-session.mjs`, `scripts/session-hook.mjs`, `scripts/file-hook.mjs`, `src/skill-catalog.mjs`, `src/skill-guidance.mjs`, `src/mcp-app.mjs`):**
  - Split lightweight `SessionStart`/`PreInvocation`/`PostInvocation` and `PostToolUse` file hooks off `src/engine.mjs` to eliminate heavy cold-start imports.
  - Added `~/.agents/skills` discovery (`user-agents`, with `~/.gemini` precedence), `Stop` hook & `cwd` fallback, Appearance typeface inheritance in the MCP App dashboard, fixed `loop?.findings` advisory lookup, and added inline MCP argument hints for cross-file queries.
- **Reproducible harness benchmark & visual report (`benchmarks/harness-bench.mjs`, `assets/benchmark-comparison.svg`, `docs/HARNESS_UPGRADE_ARCHITECTURE.md`):** Added `npm run benchmark:harness` and an animated SVG benchmark summary based strictly on measured local data.

## [1.3.2] - 2026-12-08

### Improved

- **Clearer `SessionStart` Always-On banner (`scripts/hook.mjs`):** Reformatted `ALWAYS_ON_POLICY` into a concise bulleted banner (`[PILAH Always-On] Active.`) explaining when to stay native-first, when to run a scoped `pilah_context` call, and active guardrails while remaining within the 350-character budget.
- **Interactive `PreInvocation` Skill & Loop advisories (`src/skill-guidance.mjs`):**
  - Updated Skill recommendation banners (`[PILAH PreInvocation] Matched guides for this step`) with workspace and active task phase context.
  - Wired `analyzeTaskActivity()` into `PreInvocation` so `always-on` sessions surface deduplicated `[PILAH Loop Advisory]` hints when an explicitly linked task hits repeated file reads, repeated edits, repeated failing commands, repeated errors, or high activity without a checkpoint.
- **Interactive Hook Pipeline & Filter UI in Dashboard (`src/mcp-app.mjs`):** Added a 5-stage visual Hook Pipeline Strip (`SessionStart` → `PreInvocation` → `PreToolUse` → `PostToolUse` → `PostInvocation`) with live counts, interactive filter pills (`All`, `SessionStart`, `PreInvocation`, `Tool Hooks`, `PostInvocation`), and a plain-language **"What PILAH did"** column in *Recent hook observations*.
- **Live Hook Inspector CLI (`scripts/pilah.mjs`):** Added `pilah hooks [--limit 15]` (and updated CLI help) to inspect active mode, skill guidance status, stage counts, and human-readable recent hook events.
- **Documentation & release consistency:** Aligned release metadata, CLI help output, and documentation terminology across the repository.

## [1.3.1] - 2026-12-07

### Fixed & Improved

- **Eliminated duplicate `read_file` hook spawn (`hooks.json`):** Split `skill-usage-hook.mjs` and `hook.mjs` matchers so `read_file` invokes `scripts/hook.mjs` once instead of twice per read.
- **Dashboard P0/P1 upgrades (`src/mcp-app.mjs`, `src/mcp.mjs`):**
  - Added strict `Content-Security-Policy` meta tag, `:focus-visible` keyboard focus rings, and `Invalid Date` guard in `when()`.
  - Handled static `about:` (`srcdoc`) iframe refresh via `postMessage` + clear status notice while retaining `window.location.reload()` for non-`srcdoc` hosts.
  - Distinguished `snapshot_error` from `not_authorized` in `dashboardSnapshot()`.
  - Exposed Agent Harness P1 data in the dashboard: **Checker Audits** (`task_reviews`), bound acceptance plan counts, `inconclusive`/`stale` verdict buckets, and canonical `progress_log.next_step` in Tasks.
  - Upgraded SVG Memory Graph to support up to 240 nodes with dynamic scrollable SVG height and a dynamic legend switching between Source and Task Memory graphs.
- **Modularized path/file guards (`src/path-guard.mjs`):** Extracted pure path, symlink, protected-root, and bounded-read primitives from `src/security.mjs` while preserving 100% of public exports via re-export.

- **Agent Harness P0/P1 implementation:** merged instruction-tier reporting and Maker–Checker guidance, SQLite schema v3 progress logs and append-only review/evidence relationships, explicit reviewer handoff, task-bound persisted acceptance plans, and revision-bound structured Checker audits. The four-tool public MCP schema remains 5,890 bytes (310 bytes below the 6,200-byte gate). PR #184 passed 574 tests and the full 9-job Node/OS matrix.
- **Actionable `audit_contract` MCP diagnostics:** `src/mcp-diagnostics.mjs` now classifies `pilah_evidence(operation="audit")` argument errors as `invalid_tool_arguments` and returns a static, redacted `audit_contract` hint without adding bytes to `tools/list` (`575/575` tests pass). Live `agy` CLI `1.5.25` verification exercised H01–H08 and D6-01–D6-07 across separate Maker/Checker conversations and a fresh isolated workspace; controlled 5-pair A/B benchmarks ([#127](https://github.com/alifakbxr/pilah/issues/127)) and independent F01–F18 / privacy review ([#188](https://github.com/alifakbxr/pilah/issues/188)) remain open.

- Added opt-in paired PILAH Integrity Benchmark performance measurement (`--performance`) with alternating baseline/full-evaluator runs, warm-up pairs, raw timings, median overhead, and p95 overhead. This is a local comparison, not a production performance claim.

- Added a bounded, local-only hook event ledger for SessionStart, PreInvocation, PostInvocation, PreToolUse and PostToolUse. The MCP App dashboard shows recent lifecycle observations independently of indexed workspace telemetry. Event records exclude prompt text, file contents, command arguments and workspace paths. The dashboard remains a refreshed snapshot; persistent chat-composer overlays are not supported by the documented hook API.

## [1.3.0] - 2026-12-04

- **Documentation refresh (6 December 2026):** aligned installation, mode configuration, hook lifecycle, Continue Chat heartbeat, dashboard evidence boundaries, legacy-state reset, and host acceptance guidance with the current merged 1.3.0 source. Documented the clean-install preflight separately from live IDE acceptance.

- **Continue Chat and dashboard data continuity:** consolidated session heartbeat and Skill guidance into one explicit PreInvocation hook, enabled the hook group, resolve dashboard session/guidance records across plugin and user data locations, and show actionable diagnostics instead of silently empty dashboard sections. No automatic workspace indexing or inferred activity is introduced.

- **Antigravity customization budget:** all four MCP tools now use lazy discovery, the plugin opts into the validated minimal schema projection, and Skill routing metadata is shorter. Runtime argument validation and the complete tool/action surface remain unchanged. Local preflight now checks the configured schema profile and lazy/eager split.

- **PILAH-only identity:** removed all retired pre-PILAH executables and tool aliases, MCP URI aliases, telemetry labels, and benchmark/evidence schema aliases. The package exposes only `pilah`; MCP accepts only `pilah_*` tools. Existing settings, workspace grants, release trust files, and databases remain readable as migration inputs, while new writes use PILAH config paths and `pilah.sqlite`. Legacy source data is preserved rather than deleted.

### Added
- **Bounded multi-file source slices:** pilah_context action=slices reads up to six explicit relative path:line-range excerpts with numbered lines, secret-like line redaction, sensitive-path and symlink guards, and aggregate byte/line budgets.
- **Budgeted graph-ranked context planning:** pilah_context action=plan selects relevant files and symbols from task intent in query, explicit seed paths and direct dependency/test relationships and bounded graph ranking. It provides approximate line windows, explainable graph evidence, deferred candidates and explicit context-budget uncertainty.
- **Adaptive task workflow:** pilah_context action=plan now includes a risk- and complexity-aware lifecycle from discovery through handoff, with approval gates and verification requirements. It does not execute phases or launch workers.
- **Instruction quality audit:** pilah_context action=instructions fingerprints bounded instruction files, identifies drift, duplicates and possible conflicts, scores quality signals and surfaces revision-matched decisions from completed task handoffs as approval-gated proposals without editing project rules.
- **Positive and negative skill-routing evaluations:** adds representative specialist prompts and routine-task abstention checks to measure routing precision and coverage.
- **Bounded batch symbol queries:** pilah_context action=batch_query resolves up to six distinct symbols/terms in one read-only call, deduplicates shared nodes/relations and reports explicit per-query and aggregate truncation.
- **Local MCP lifecycle diagnostics:** npm run mcp:check performs the complete initialize/initialized-notification/tools-list stdio lifecycle in isolated HOME, user-profile, application-data and plugin-data roots; it validates the configured entrypoint, tool inventory and eager/lazy split without claiming live Antigravity registry acceptance.
- **Adaptive source-window budgets:** `pilah_context(action="plan", budget_tokens=...)` now honors the caller's bounded 250–8,000 estimate budget, applies the Compact cap, uses a conservative byte/line source-window estimate and never exceeds the selected budget to force seed files.
- **Descriptor-pinned source slices:** bounded source excerpts now use no-follow, size-limited descriptor reads with inode and metadata checks to reduce symlink and time-of-check/time-of-use risks.
- **Opt-in schema compatibility profile:** PILAH_MCP_SCHEMA_PROFILE=minimal omits only schema bounds independently enforced by PILAH's runtime validator plus the non-validating default annotation. Standard schema output remains the default; runtime validation is unchanged.
- **Resumed-task Skill guidance:** PreInvocation routing now combines the latest user input with an explicitly linked task goal, phase and checkpoint, or a recent explicit recovery checkpoint when no task record exists.
- **Bounded recommendation lifecycle:** Skill guidance deduplicates repeated recommendations while allowing a limited number of new task/phase recommendations within one conversation.
- **Modern Skill-read observation:** successful complete `read_file` Skill reads are observed alongside legacy `view_file` reads.
- **Human-readable guidance:** recommendations use plain language and clearly distinguish suggested Skills from Skills confirmed as loaded.
- **Privacy-safe hook status:** the last Skill-guidance decision is stored locally as a bounded status record without prompts, transcripts, project paths or raw conversation IDs, and is exposed through `pilah://status`.
- **Dual-era MCP stdio compatibility:** adds the modern `2026-07-28` stateless discovery/request envelope, required result metadata and cache hints for list/read operations while preserving the complete legacy initialize-era protocol set. The local lifecycle diagnostic now probes both eras. HTTP transport, Tasks extension, subscriptions and multi-round-trip requests remain unsupported and are not advertised.
- **MCP protocol matrix fixture correction:** local lifecycle tests now simulate the exact protocol version requested for each compatibility probe.

## [1.2.0] - 2026-12-03

### Added

- **Agent Skills discovery & routing:** Read-only metadata inventory for workspace, repository personal, global, CLI-only, IDE legacy, and plugin Skills (`src/skill-catalog.mjs`, `src/skill-discovery.mjs`, `src/skill-metadata-cache.mjs`). Added deterministic bilingual (EN/ID) lexical ranking with usage tie-breaking (`src/skill-ranking.mjs`, `src/skill-guidance.mjs`, `src/capability-router.mjs`, `src/skill-usage.mjs`), `PreInvocation` (`scripts/skill-hook.mjs`) and `PostToolUse`/`view_file` (`scripts/skill-usage-hook.mjs`) hooks, and the synthetic routing benchmark (`benchmarks/skill-routing.mjs`). See [Agent Skills discovery](docs/SKILL_DISCOVERY.md).
- **Task Continuity Phase 0–1 (Durable task state):** Added durable task, checkpoint, and handoff tables in `schemas/database.sql` and `src/task-continuity.mjs`, exposed via `task_start`, `task_checkpoint`, `task_status`, and `task_handoff` on `pilah_evidence`. See [Phase 0](docs/TASK_CONTINUITY_PHASE_0.md) and [Phase 1](docs/TASK_CONTINUITY_PHASE_1.md).
- **Task Continuity Phase 2 (Incremental task context):** Added bounded file-hash snapshots and direct-import staleness verification (`src/task-context.mjs`) via `task_context_capture` and `task_context_restore`. See [Phase 2](docs/TASK_CONTINUITY_PHASE_2.md).
- **Task Continuity Phase 3 (Activity-based loop detection):** Added metadata-only `PostToolUse` native tool activity tracking (`src/task-activity.mjs`) and on-demand `task_loop_check` over a fixed 30-minute window for repeated file reads, repeated edits, repeated failing commands, repeated error fingerprints, and high activity without checkpoints. See [Phase 3](docs/TASK_CONTINUITY_PHASE_3.md).
- **Task Continuity Phase 4 (Benchmark continuity metrics):** Added allowlisted repeated-read/command activity metrics and matched-pair delta summaries in `benchmarks/capture-quality.mjs`, `benchmarks/ab-evaluate.mjs`, and `scripts/export-benchmark.mjs`. See [Phase 4](docs/TASK_CONTINUITY_PHASE_4.md).

### Changed

- Made revision and graph index updates atomic in `src/storage.mjs`.
- Normalized OS file path separators/casing and command whitespace before hashing activity fingerprints.
- Trimmed MCP schema and `skills/pilah/SKILL.md` descriptions to preserve prompt budget.

## [1.1.1] - 2026-11-27

### Documentation alignment and release status

- Separated the 1.1.1 source baseline from the latest npmjs publication recorded by the project, `@aliip/pilah@1.1.0`; no 1.1.1 registry publication is claimed.
- Documented the existing `v1.1.1` tag and GitHub Release as source-only references, not package publication or authorization.
- Corrected release-trigger documentation to match the checked-in `workflow_dispatch`-only publishing workflows.
- Restored explicit npm CLI, Antigravity CLI and source-checkout installation paths.
- Aligned host-check text fixtures with the package manifest version.

## [1.1.0] - 2026-11-27

### Stable source baseline

- Consolidated the native-first workflow around four MCP tools: `pilah_context`, `pilah_impact`, `pilah_verify`, and `pilah_evidence`.
- Maintained bounded workspace authorization, local-only code intelligence, revision-aware impact pagination, privacy-aware artifact/evidence tracking, and read-only host diagnostics.
- Added offline headless-capture auditing and fail-closed A/B quality classification. Permission-denied, empty-response, quota-limited, incomplete, and unaccepted runs cannot create misleading completed-task token medians.
- Preserved separate provider-reported token attempts and externally accepted-task denominators. No measured causal savings are claimed.
- Aligned the npm package, lockfile, plugin manifest, CLI/MCP version contract and MCP dashboard version display.
- Consolidated current documentation, validation boundaries and release instructions. Historical implementation notes remain in Git history.

### Compatibility

- Node.js >=22.13.0; normal CI targets Node 24 on Ubuntu, macOS and Windows.
- The full 9-job Node 22/24/26.13.1 × 3-OS matrix remains a manual pre-release check.
- Retired A2A/VerifyKit CLI entrypoints and MCP tool aliases are removed. New settings, grants, runtime state, and SQLite databases use PILAH paths and identifiers. Existing local state is preserved through read-only migration from known legacy paths; the source files/databases are not deleted.

### Release and benchmark status

The 1.1.0 source baseline was tagged `v1.1.0`; the project records `@aliip/pilah@1.1.0` as manually published to npmjs. The visible repository Actions history does not contain a matching guarded publish-workflow run, and no signed approval artifact is linked from the repository. Whether separate out-of-band approval existed cannot be determined from this repository. Do not infer npm dist-tags from this changelog; verify them against the live registry. This historical publication does not authorize 1.1.1 or any future release. Formal independent external verification (F01–F18 acceptance, live installed Antigravity audit, and signed release authorization) remains uncertified and tracked in the validation backlog.

## [1.0.4] - 2026-11-27

- Hardened MCP impact pagination and tested the stdio continuation path.
- Added the private headless CLI audit and associated source-level regression tests.
- Reworked A/B reporting to distinguish attempts from mechanically complete and independently accepted tasks.

## [1.0.3] - 2026-11-25

- Source hardening, CLI/host checks, cross-platform test coverage and release-authorization prerequisites.
- The historical npmjs 1.0.3 publication attempt failed with `EOTP`. This is not evidence of any later version being published.

For current procedures, see [release process](docs/RELEASE.md), [build status](BUILD_STATUS.md) and [validation backlog](docs/MAIN_VALIDATION_BACKLOG.md).
