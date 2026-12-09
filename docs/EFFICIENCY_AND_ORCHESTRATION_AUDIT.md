# PILAH — Efficiency, Skills Rotation & Native Orchestration Audit

## 1. Official Antigravity Compatibility Matrix (Verified from `antigravity.google/docs`)

| Capability | App | IDE | CLI | Availability | Invocation Method |
| --- | --- | --- | --- | --- | --- |
| **Agent Skills** | Yes | Yes | Yes | All plans | Progressive disclosure (`SKILL.md` frontmatter); `/<skill-name>` or autonomous `read_file` |
| **`/boost`** | Yes | Yes | Yes | Paid plans only | User/host slash command (`/boost <task>`) |
| **`/swarm`** | Yes | No | Yes | All plans | User/host slash command (`/swarm <task>`) |
| **`/teamwork`** | Yes | Yes | Yes | Paid plans only | User/host slash command (`/teamwork <task>`) |
| **`/compact`** | Yes | No | Yes | All plans | User/host slash command (`/compact [focus]`) |
| **`/run-workflow`** | Yes | No | Yes | All plans | Host tool `run_workflow` / `/run-workflow` |
| **Subagents** | Yes | Yes | Yes | All plans | Host tool `invoke_subagent` (`research`, `browser`, `self`, custom `.md`) |
| **Browser** | Yes | Yes | Yes | All plans (App built-in on personal; Chrome on CLI/business) | `/browser` or `browser` subagent |

> **Critical Integration Boundary:** Antigravity slash commands (`/boost`, `/swarm`, `/teamwork`, `/compact`) are **host-interpreted UI/CLI commands**, not callable MCP functions. PILAH recommends them with surface/plan awareness and never fabricates programmatic execution.

## 2. Root-Cause Analysis

### Problem A — Quota Overhead on Simple Tasks
1. **`PreInvocation` (`scripts/pre-invocation-hook.mjs` -> `src/skill-guidance.mjs`)** unconditionally opened SQLite `Store`, queried `tasks`, `recovery_checkpoints`, and ran `scanAll()` across all global/workspace/plugin skill roots on **every** turn — even for trivial 4-word edits (`"fix button label"`).
2. **Fix:** Add a fast-path trivial-task classifier (`classifyTaskComplexity` in `src/task-workflow.mjs` / `src/skill-guidance.mjs`): for short, low-risk, single-file/copy prompts with no cross-file/skill/orchestration signals and no active task/checkpoint, `PreInvocation` exits immediately with `{}` (zero SQLite, zero filesystem scan, zero injected tokens).

### Problem B — Broken Symlinked Skills & Incomplete Rotation
1. **`src/skill-catalog.mjs`** used `fs.lstatSync` and rejected `s.isSymbolicLink()` in `safeDir()`, `safeFile()`, `safeChain()`, and `scanSkillRoot()`. Every symlinked global skill directory or symlinked `SKILL.md` was silently dropped.
2. **Fix:**
   - Resolve symlinks safely via `fs.realpathSync` with `visitedRealDirs` cycle detection, dangling-symlink / permission-error diagnostics (`excluded_reasons`), and `statSync` on the resolved target for cache invalidation (so editing or retargeting a symlinked skill invalidates `skill-metadata-cache.json`).
   - Return `filePath` (for local host `read_file` activation) in `recommendSkills()` while keeping `discoverSkills()` redacted when needed, and include the exact `SKILL.md` path in `[PILAH PreInvocation]` so the agent can immediately load it on demand without scanning.

### Problem C — Incomplete Native Orchestration Decisions
1. **`src/orchestration-advisor.mjs`** only modeled `['/swarm', '/teamwork', '/boost', '@subagent']`, omitting `/run-workflow`, `/compact`, `/browser`, surface availability (`app` | `cli` | `ide`), and negative/abstention reasons.
2. **Fix:** Expand `adviseOrchestration()` with a verified **Native Capability Registry** (`SURFACE_CAPABILITIES`), surface-aware filtering, `/run-workflow` (repeatable batch/multi-stage), `/compact` (only when `context_saturated: true` on `app`/`cli`), `/browser` (UI/visual verification), and compact `rejected_alternatives` observability.
