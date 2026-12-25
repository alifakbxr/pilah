# PILAH Configuration & CLI Reference

This document covers all configurable environment variables, settings, CLI commands, terminal statusline integration, and platform compatibility.

---

## Environment Variables

| Variable | Type / Default | Description |
| :--- | :--- | :--- |
| `PILAH_MODE` | `always-on` \| `on-demand` (default: `on-demand`) | Operational mode for hooks. Fresh installations default to `on-demand` (lightweight lifecycle observation runs without automatic `SessionStart` policy injection); explicit `always-on` settings in `settings.json` or `PILAH_MODE=always-on` are preserved and enable compact `SessionStart` and inline `PreInvocation` guidance. |
| `PILAH_DATA_DIR` | File path (default: `~/.local/share/pilah` or OS equivalent) | Path where PILAH stores local SQLite databases (`pilah.sqlite`), session-isolated runtime status, and task logs. |
| `PILAH_MCP_SCHEMA_PROFILE` | `minimal` \| `standard` (default: `minimal`) | MCP tool definition profile. `minimal` uses a compact schema (`5,489` bytes across 4 tools) to minimize model prompt token overhead; `standard` exposes expanded schema bounds. |
| `PILAH_AUTOFILTER` | `0` \| `1` (default: `0`) | When enabled (`1`), pre-compresses noisy test and git command outputs automatically before returning to model context. |

---

## CLI Commands Reference

Execute commands via `pilah <command>` (or `node scripts/pilah.mjs <command>`):

### Diagnostics & Lifecycle
- `pilah doctor [--public]`: Inspect Node runtime, database health, workspace trust list, and active hook mode. With `--public`, prints a privacy-sanitized report safe for sharing.
- `pilah status [--json] [--conversation ID]`: Show current PILAH runtime state (`Enabled`, `Idle`, `Analyzing`, `Preparing Context`, `Executing`, `Verifying`, `Waiting`, `Completed`, `Error`, `Degraded`, `Disabled`, `Unknown`) and active task duration.
- `pilah activity [--limit 20] [--conversation ID]` / `pilah trace`: Show recent isolated runtime sessions and metadata-only event ledger records.
- `pilah hooks [--limit 15]`: Display live hook pipeline summary and recent metadata-only lifecycle events.
- `pilah host-check`: Run local fail-closed Antigravity CLI and plugin discovery preflight checks.

### Workspace Trust & Permissions
- `pilah allow <absolute-path>`: Authorize a project workspace for indexing, analysis, and verification.
- `pilah revoke <absolute-path>`: Remove a workspace from the authorized list.
- `pilah autotrust [antigravity-trust|active-only|project-markers|off]`: Configure workspace auto-trust policy.

### Performance & Filtering
- `pilah filter [--kind auto|git_status|git_diff|git_log|test_output|build_log|search_output|file_listing|package_meta|json_output|generic] [--command cmd] [--tee] [--raw id] [--compress] [--level light|standard|dense] [--mask-history] [--max-lines 80] [--json]`: Compress verbose CLI output, prose instructions (`--compress`), or JSON turn histories (`--mask-history`) while preserving error messages, stack traces, and safety rules. With `--tee`, persists raw output in `$PILAH_DATA_DIR/raw_output/` (`0o600`) for retrieval via `--raw <id>`.
- `pilah compact [on|off|toggle|status]`: Inspect or toggle PILAH compact mode.
- `pilah autofilter [on|off|toggle|status]`: Toggle automatic PreToolUse output filtering (`--tee --command`) for safe noisy test, lint, build, and git commands when compact mode is also enabled.
- `pilah skeleton [--distill] <workspace> <file...>`: Strip non-critical comments via native lexer to preview token reductions (with `--distill` collapsing long bodies).

### Analysis & Tasks
- `pilah inspect <workspace>`: Build or update the incremental code graph for a project and display coverage statistics.
- `pilah brief <workspace> [--changed a,b] [--query "..."] [--task <id>] [--conversation <id>] [--diagnostic]`: Single-call CLI-first workflow combining incremental sync, changed-file discovery, bounded impact analysis, revision-cached context assembly, and optional task-bound integrity assessment without requiring MCP. Returns compact JSON by default (`--diagnostic` for full detail).
- `pilah impact <workspace> [paths...]`: Calculate direct importers, dependent test files, and static blast radius for specified paths.
- `pilah integrity <workspace> <task_id> [--complexity low|medium|high]`: Execute a 4-layer deterministic and behavioral task integrity assessment.
- `pilah tokens [--json] [--limit 10] [--conversation ID] [--usage-file output.json]`: Read and analyze conversation token usage from local Antigravity transcripts without uploading logs.
- `pilah quota [snapshot|report|compare] [--live] [--task-id id] [--phase before|after|point] [--ai-credits n] [--confidence official_cli|manual_user_reported|unavailable] [--account-label name] [--tier free|pro|ultra] [--model id] [--effort level] [--weekly pct] [--5h pct] [--accepted-tasks n]`: Record, summarize, and compare task-bound local-first quota snapshots (`agy usage --json` or manual `/usage` observations). Official user-visible quota metrics are strictly separated from locally observable execution metrics; missing official snapshots report `official_quota_unavailable`.
- Reproducible experiment planning: run `node benchmarks/quota-experiment-protocol.mjs --plan --profile neon_pro_medium|hydrogen_free_medium --repeats 3` to generate a deterministic counterbalanced schedule (live execution requires explicit approval).
- `pilah privacy status <workspace>`: Inspect local workspace-scoped SQLite storage and retention.
- `pilah privacy purge <workspace> --confirm-purge`: Permanently delete all stored rows for a specific workspace.

---

## Terminal Statusline Integration (`agy`)

PILAH provides native, real-time statusline integration for the Antigravity CLI (`agy`) with zero extra LLM calls.

### Setup

Add the following to your Antigravity settings file (`~/.gemini/antigravity/settings.json` or `.gemini/settings.json`):

```json
{
  "statusLine": {
    "command": "node /path/to/pilah/scripts/statusline.mjs",
    "stack_with_default": true
  }
}
```

### Display Behavior

The statusline reads terminal width from stdin:
- **Wide Terminals (`>= 60` cols):** `[PILAH] ⚡ <State> · <Activity> (<duration>ms)` or `[PILAH] 🟢 Idle`
- **Narrow Terminals (`< 60` cols):** `[PILAH] <State>`

### Runtime States
PILAH accurately transitions across 12 distinct states:
1. `Enabled`: Session initialized (`SessionStart`).
2. `Idle`: Standing by; no active tool or hook execution.
3. `Analyzing`: Computing change blast radius (`pilah_impact`).
4. `Preparing Context`: Filtering and ranking symbols (`pilah_context`).
5. `Executing`: Recording task execution or evidence (`pilah_evidence`).
6. `Verifying`: Evaluating test evidence or handoffs (`pilah_verify`).
7. `Waiting`: Model turn complete (`PostInvocation`); awaiting next action.
8. `Completed`: Session or task completed cleanly.
9. `Error`: Tool or hook execution encountered a failure.
10. `Degraded`: Stale active state demoted after 5 minutes of inactivity.
11. `Disabled`: Plugin toggled off or inactive.
12. `Unknown`: No observed runtime state for the requested session.

---

## Platform Compatibility

- **Runtimes:** Node.js `>= 22.13.0` (evaluated against Node 22, 24, and 26).
- **Operating Systems:** Linux (Ubuntu, Debian, Fedora, Arch), macOS (Apple Silicon & Intel), Windows 10/11 (PowerShell & Command Prompt with native path handling).
- **Host Platforms:** Antigravity CLI (`agy`, plain-text MCP + native `statusLine.command`), Google Antigravity IDE (plain-text MCP + lifecycle hooks), Google Antigravity App (interactive SEP-1865 MCP App card `ui://pilah/status.html` rendered via `pilah_context` `_meta.ui.resourceUri` with refreshed-snapshot semantics and live `Refresh` action).
- **Data Protection:** All indexes and metadata reside in a local SQLite database (`node:sqlite`). No data is sent to external services or cloud registries.
