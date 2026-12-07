# PILAH — architecture

PILAH is a **local-first, native-first engineering support layer** for Google Antigravity. Antigravity remains responsible for reasoning, file edits, terminal/browser actions, host permissions and optional native agents. PILAH provides scoped code intelligence, candidate impact, structured verification planning, and evidence/recovery diagnostics. It is **not** an agent runtime, language server, arbitrary shell executor or a guarantee of model cost savings.

## Runtime surface

- **Plugin:** `plugin.json`, `mcp_config.json`, `hooks.json`, `rules/AGENTS.md`, `skills/pilah/SKILL.md`. The current hook group is `pilah-session-telemetry` and is enabled in the plugin manifest.
- **Four public MCP tools:** `pilah_context`, `pilah_impact`, `pilah_verify`, `pilah_evidence`. They use JSON-RPC 2.0 over stdio and require an authorized absolute workspace. All four tools are lazy-loaded to avoid per-turn schema injection; the host retrieves each cached schema on demand.
- **Identity and migration:** public MCP calls use only `pilah_*`, and the sole CLI is `scripts/pilah.mjs`. Retired CLI and tool aliases are removed. Existing local settings, grants, release trust records and databases are read only as migration inputs; new writes use the shared `~/.config/pilah` store (or an explicit `PILAH_DATA_DIR` override) and `pilah.sqlite`. The host-provided `PLUGIN_DATA` is treated only as a migration source because Antigravity documents it for MCP server processes, not as a shared hook/MCP environment contract. Migration sources are preserved, not destructively deleted.
- **Runtime:** Node.js >=22.13.0 with built-in SQLite, no third-party npm runtime dependency, no automatic network service and no arbitrary project-command MCP tool.

## Hook lifecycle and operating modes

Fresh installations default to **On-Demand**. `node scripts/pilah.mjs mode always-on` explicitly enables proactive guidance; `node scripts/pilah.mjs mode on-demand` disables it. Read the setting with `node scripts/pilah.mjs mode status` (or `mode` with no argument). The setting is user-level in `~/.config/pilah/settings.json` unless `PILAH_DATA_DIR` overrides the configuration root.

- `SessionStart` records the active session and, in Always-On only, injects the compact native-first policy.
- `PreInvocation` runs `scripts/pre-invocation-hook.mjs`: it refreshes the session heartbeat and may add a short Skill hint only for a high-confidence match in an authorized workspace.
- `PostInvocation` refreshes the same session heartbeat after a model invocation. Continue Chat may reuse the same conversation ID; the timestamp is refreshed rather than creating a new session.
- `PostToolUse` records supported bounded activity and evidence metadata. It does not capture arbitrary prompts or raw tool output.

On-Demand still permits local hook telemetry and manual MCP calls, but injects no proactive policy or Skill guidance. Lifecycle events are written to a bounded local hook ledger (`hook-events/`, metadata only) and surfaced separately from MCP tool telemetry in the dashboard, including before the workspace has been indexed. The dashboard is a refreshed snapshot, not a live chat overlay. Antigravity hooks do not provide a supported persistent composer/capsule UI API.  Always-On changes guidance behavior, not workspace permissions. Neither mode makes the agent call PILAH tools automatically: all four MCP tools remain lazy and native-first abstention is intentional.

## Components

| Component | Function | Known boundary |
| --- | --- | --- |
| [Security](../src/security.mjs) and [path guard](../src/path-guard.mjs) | Workspace trust/revocation, protected paths, settings and bounded file reads | No authorization from untrusted tool arguments |
| [Scanner](../src/scanner.mjs) and [graph](../src/graph.mjs) | Static symbols, directional imports (including local Composer PSR-4 and configured JS/TS aliases), and heuristic test candidates | Not a compiler, full LSP or complete cross-language dependency graph |
| [Engine](../src/engine.mjs) and [MCP server](../src/mcp.mjs) | Four bounded public operations, JSON-RPC errors, read-first calls | Cannot edit code or control Antigravity |
| [Storage](../src/storage.mjs) | Local SQLite index, revision metadata, opt-in checkpoints, incident evidence and consent-gated workspace purge | Explicitly saved notes may include private user-supplied content |
| [Task continuity](../src/task-continuity.mjs), [context](../src/task-context.mjs), and [activity](../src/task-activity.mjs) | Durable task state, versioned checkpoints, bounded file-hash snapshots, and metadata-only activity loop checks (`task_*` operations) | Does not inject file contents, orchestrate workers, or prove workspace-wide freshness |
| [Skill discovery](../src/skill-catalog.mjs), [ranking](../src/skill-ranking.mjs), and [hooks](../scripts/pre-invocation-hook.mjs) | Read-only Skill metadata inventory and deterministic EN/ID ranking; `SessionStart` policy injection, authorized high-confidence `PreInvocation` hints, and `PostInvocation` session heartbeat | Does not read Skill bodies, activate Skills, guarantee host context inclusion, or automatically call MCP tools |
| [Verification](../src/verification.mjs) | Given/When/Then scope, machine-report assessment | Local tests do not independently certify visual, security, hardware or production outcomes |
| [Token diagnostics](../src/tokens.mjs) | Local provenance, size estimates and eligible session usage | Does not prove model token savings or billing |
| [RCA](../src/rca.mjs) | Bounded hypothesis and falsification notes | Local evidence is not independent causal proof |
| [Router](../src/workflow-router.mjs) and [capability router](../src/capability-router.mjs) | Deterministic native-only versus scoped PILAH advice and Skill capability routing | Does not switch models or auto-call tools |
| [Context planner](../src/context-planner.mjs) and [task workflow](../src/task-workflow.mjs) | Budgeted graph-ranked file/symbol retrieval, bounded multi-file source slices and adaptive task phases with approval gates | Static retrieval and task classification remain heuristic; no source writes or phase execution |
| [Instruction audit](../src/instruction-drift.mjs) | Bounded instruction inventory, quality signals, duplicate/conflict candidates and revision-bound learning proposals | Scores are heuristic; project rules are never modified automatically |
| [Review context](../src/review-context.mjs) | Bounded changed-line diff, secret redaction and review packet with impact, instruction and risk context | Context only; no correctness verdict or untracked-file review; runs read-only git diff only |

## Versioned graph index

`src/scanner.mjs` includes an explicit `GRAPH_INDEX_VERSION` in each source snapshot fingerprint. This invalidates a previously persisted SQLite dependency graph when PILAH's static parsing semantics are upgraded, even if project files themselves are untouched. The engine rebuilds the graph using the authorized workspace's current files. This is distinct from user edits: the source-index revision may change after a plugin update, intentionally invalidating prior evidence freshness claims rather than reusing relationships from an older scanner.

Do not automatically increment this version for documentation changes. Bump it when symbol/import/relationship generation changes and preserve a regression test that loads an older index revision. Existing workspace grants, user notes and project source are not deleted.

## Engineering flow

1. **Native first.** If the task is clear, use zero PILAH calls. Prefer existing project code or platform primitives before adding code.
2. **Bound uncertainty.** For cross-file tasks, use `pilah_context(action="plan")` to select a budgeted set of relevant files and symbols. The same plan includes adaptive phases and approval gates based on task complexity, risk and available scope. Use `pilah_impact` after identifying actual changed entry points; do not automatically chain.
3. **Reproduce and implement.** Antigravity executes approved project commands and changes source. Use a minimal complete patch, preserving validation, permissions, accessibility and public contracts.
4. **Verify at the right level.** Define typed plans for risk, run existing native test tools, attach exact named evidence where available. Changed source revisions invalidate stale evidence. Browser/security/hardware/independent claims need independent execution.
5. **Handoff.** State changed scope, observed results, failures, `not tested` cases and provenance. Never derive savings from response sizes or call counts.

## Trust, privacy and release

Project root authorization is mandatory; protected paths, credential files, unsafe symlinks, unauthorized descendants and source/evidence staleness are denied or flagged. Automatic full Markdown snapshots and user-global Context Guardian are disabled by default; opt-in features may retain local state or add invocation overhead. No agent or plugin may manufacture passing independent acceptance evidence.

The [current status](../BUILD_STATUS.md), [security model](SECURITY.md), [MCP contracts](CONTRACTS.md) and [validation backlog](MAIN_VALIDATION_BACKLOG.md) determine operational claims. **Repository CI is not an installed Antigravity E2E or authorized package release.**

## Index freshness and legacy telemetry

The persisted file hash cache is an I/O optimization, never proof that unchanged `mtime` and size imply unchanged content. Cache reuse now also requires a matching filesystem `ctime`; old databases with no `ctime_ms` are upgraded in place and must re-read the first eligible file. Normal source modification with restored `mtime` but changed `ctime` invalidates cached hashes and rebuilds the graph. Filesystem timestamps are still not cryptographic change detection: high-assurance verification runs rehash source with `verifyIntegrity:true`. Unreadable directories mark the source inventory incomplete, preventing false freshness claims. The new metadata column does not erase old graph rows, revisions, evidence or workspace permissions.

Historical SQLite `nodes`/`edges` `revision_id` values are insertion/update provenance, **not** per-row freshness certificates. Unchanged rows legitimately retain older revisions after a new graph snapshot. The active workspace revision and current source snapshot determine the index revision; never count rows whose provenance differs from the active revision as stale without checking index consistency. Old telemetry `tokens_saved` is retained for compatibility but ignored for model usage and net savings; only matched provider-reported token usage establishes savings.

## Graph accuracy and scan telemetry

Group-qualified Composer PSR-4 imports are resolved only when a concrete, indexed local target file exists. These are static hints, not runtime Laravel route/container proof. The index algorithm is versioned, and a graph format change triggers rebuild on unchanged source. Stale individual row provenance does not imply a stale workspace snapshot. Source integrity is verified for risk-sensitive operations; cache freshness shortcuts are not security proof.

Telemetry records bounded scanner elapsed time, files and bytes read, and metadata cache reuse. This is **local workload instrumentation**, not provider token usage or demonstrated performance improvement. Legacy `tokens_saved` counters are ignored. The opt-in redacted export omits workspace paths, SQL rows, transcript content, incident text, and artifacts.
