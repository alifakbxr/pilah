# PILAH — threat model and safety boundaries

## Operating mode is not a trust grant

PILAH defaults to On-Demand. Always-On is an explicit user-level preference that enables prompt guidance; it does not authorize a workspace, weaken protected-root checks, enable a disabled plugin, or make lazy MCP tools callable without host discovery. After a clean reset, re-authorize each project before expecting workspace-scoped Skill guidance or MCP operations. Turning Always-On off stops proactive guidance but does not remove local session telemetry or revoke previously granted workspace access.

## Operating mode is not a trust grant

PILAH defaults to On-Demand. Always-On is an explicit user-level preference that enables prompt guidance; it does not authorize a workspace, weaken protected-root checks, enable a disabled plugin, or make lazy MCP tools callable without host discovery. After a clean reset, re-authorize each project before expecting workspace-scoped Skill guidance or MCP operations. Turning Always-On off stops proactive guidance but does not remove local session telemetry or revoke previously granted workspace access.

## Trust boundaries

1. **Agent to MCP:** requests are untrusted inputs. Schema validation checks known arguments, array item schemas, types, bounds, and unknown keys, and the engine enforces path and size limits.
2. **MCP to filesystem:** workspaces must be explicitly authorized via the CLI (`node scripts/pilah.mjs allow <path>`) or present in Antigravity's built-in user trust lists (IDE `state.vscdb` Workspace Trust `content.trust.model.key` and CLI `trustedWorkspaces`), configurable via `autoTrust` (`antigravity-trust` | `active-only` | `project-markers` | `off`). Explicit revocation overrides all automatic trust. `active-only` requires a workspace found in both the IDE/CLI trust sources and the latest bounded SessionStart hook record; untrusted process arguments are never accepted as authorization. `project-markers` is an opt-in historical-project discovery mode and must not be used as a substitute for independently reviewed authorization. Protected roots (`/`, `~`, `~/Documents`, `~/Downloads`, `~/Desktop`, `~/Music`, `~/Pictures`, `~/Videos`, `~/.config`, `~/.gemini`, `~/.ssh`, `~/.aws`, `~/.gnupg`, `tmpdir`) are always denied, and upward ancestor authorization is blocked.
3. **MCP to storage:** indexed code metadata, hashes, evidence, telemetry counters **and explicitly saved local Markdown artifact/checkpoint content** may be persisted in `PLUGIN_DATA` (`the existing SQLite database`). Do not store credentials in user-authored notes; a bounded assignment detector is defense in depth, not full secret detection. Workspace data is keyed by a SHA-256-derived canonical path identity. The DB is local; no outbound network listener is created.
4. **External test artifacts:** machine-readable reports may be inaccurate or adversarial. Hashing detects later modification but is **not** an authenticity signature; confidence is scoped to supplied artifacts.
5. **Native Antigravity:** PILAH never increases Google permissions, bypasses sandbox prompts, accesses private endpoints, or impersonates the user's account.

## Denied behavior

- No automatic `npm install` or arbitrary script execution in project folders.
- No general `exec`, shell command, write-file, Git mutation, or browser-control MCP tool.
- Hooks (`hooks.json`) use `SessionStart`, `PreInvocation`, `PostInvocation`, targeted `PreToolUse`, and targeted `PostToolUse` events. They record bounded session/tool metadata, native test-run observations and explicitly changed Antigravity brain Markdown snapshots where permitted. `SessionStart` injects the compact native-first policy only in explicit Always-On mode. `PreInvocation` refreshes the active-session heartbeat and may offer a high-confidence Skill hint only when Always-On is enabled and the workspace is authorized. `PostInvocation` refreshes the heartbeat again, including for Continue Chat. Default On-Demand mode injects no policy or proactive Skill guidance. Hooks do not grant workspace authorization, automatically call MCP tools, run arbitrary project commands or modify repository source.
- No scanning symlink targets, `.env`, keys, credentials, lockfiles, `node_modules`, `vendor`, `.git`, build outputs, or generated caches.
- No cross-workspace retrieval and no automatic reuse of history from a project with the same basename.

## Threat test suite

Unit/integration tests include path traversal, hidden secrets, lockfiles, symlink escapes, protected roots, upward authorization rejection, unknown tool arguments and nested array validation, denied workspace reads, incomplete reports, forged totals, missing named tests, stale source, and changed artifacts. Repeat these on Windows with junctions/reparse points, on macOS with symlinks, and on Linux with mixed permissions before release.

## Residual risks

- MCP calls run with the local user's process permissions, not an OS-level sandbox applied by this plugin.
- The workspace allowlist can be edited by processes running with the same user's OS permissions.
- Static analyzers use conservative heuristics rather than full language compiler pipelines.
- Test report content may be misleading; no cryptographic proof of process provenance is provided.
- Large repositories are scanned on demand up to configured file/size caps; returned coverage may be incomplete.

## Privacy

Core MCP, hooks and local analysis make **no automatic outbound network requests**. The explicitly invoked `refresh` CLI command talks only to loopback `ANTIGRAVITY_LS_ADDRESS`; the separate optional `pilah stats` CLI command invokes an authenticated local `gh api` client to fetch GitHub repository traffic metrics over the network. Those repository clone/view counts **do not prove distinct installations**. No source code is uploaded. The allowlist and settings reside under `~/.config/pilah/`; the canonical SQLite database resides in `~/.config/pilah/data`. `PLUGIN_DATA` is treated only as a legacy migration source because the documented host environment contract does not guarantee it is shared with lifecycle hook processes. Transcript reading is local-only and read-only, skipping subagent transcripts on fallback.

## Publication security

Package publication is blocked by default unless independently pinned, signed external acceptance evidence and an Ed25519 approval signature bind the exact approved `main` commit, matching tag/package version, frozen F01–F18 registry and human approval variable. See [Release Authorization](./RELEASE_AUTHORIZATION.md). A signed report asserts provenance of a key, not independent truth of the test execution.

## Re-audit privacy and provenance controls (19 November 2026)

- **Edit-triggered Markdown history requires opt-in.** The default setting `artifact_auto_snapshot=false` prevents PostToolUse from copying full Antigravity brain Markdown into local SQLite/shadow files. This setting is **global across authorized workspaces**, so enabling it permits future edit-triggered snapshots from any authorized project; use `off` when finished. Explicit `pilah artifact-autosnapshot on|off|status` controls future snapshots; it does not purge existing versions.
- **Explicit acceptance retention:** `persist_plan:true` stores user-authored Given/When/Then and UI references locally, under the authorized workspace with source revision and manifest hash. Avoid placing customer data, credentials or sensitive text in plans. It is off by default.
- **Native execution status:** an absent top-level error is *not* success. Local test provenance requires an unambiguous zero numeric exit code; failed/unknown events clear positive report hashes and cannot certify user-visible behavior.
- **Verification scope:** neither local machine test nor native hook metadata independently authenticates visual/browser/hardware/security acceptance. `verify_handoff` and `assess` use one local evidence-type policy.
- **Permission safety:** error classifier prioritizes authorization-denied signals even in mixed parameter/page ID messages. No retries or bypass occur automatically.

These are code-level mitigations. Do not claim independent native Antigravity payload compatibility, cryptographic local test provenance, complete secret detection or any guarantee against same-user filesystem interference.

## Behavioral reliability privacy and trust (PR #36)

The optional checkpoint API `save_checkpoint` rejects recognizable plaintext credential assignments and binds user-authored decisions/pending scenarios to a source revision. It **does not** prove that notes are factual. `model_recovery` warns when source changes; `tool_recovery` never persists or echoes its error hint and only returns bounded advice. An explicit user-approved environment must be maintained for parallel native workers; PILAH does not confer new permissions. Only **synthetic, sanitized** behavioral regression fixtures were committed; real Antigravity private brain archives remain outside the public repository. See [contracts](CONTRACTS.md).

No authorization, hashing or input sanitizer is an OS-level security sandbox. Symlink and same-user races, test-run provenance and live environment privacy still require independent review before release.

## RCA notes, evidence and causal claims (19 November 2026)

RCA writes require `persist_rca:true` on each `record_incident`, `add_hypothesis`, or `assess_hypothesis` call. This is an explicit tool argument, **not proof of separate user consent**: agents must only supply it after user-approved retention. User-entered titles, hypotheses, experiment predictions, observations, criteria and candidate causes are bounded and checked for common plaintext secret assignments. This heuristic is **not a comprehensive secret detector**. SQLite records remain on local storage; there is no automatic archive upload. Evidence references are workspace- and revision-bound, report hashes are rechecked, and only exactly named unit/integration assertions may support local experiment interpretations. A local PASS is not a cryptographic witness or independent proof of causality. RCA incident signatures are SHA-256 digests of short normalized title/path descriptors and are only **recurrence hints**. Historical notes are not automatically deleted by disabling snapshot retention.

RCA cleanup is available through the existing `pilah_evidence(operation="delete_incident",persist_rca:true,confirm_deletion:true,incident_id:"...")` contract. It removes only the selected incident/hypotheses in an atomic transaction, **not other evidence or plans**. Logical deletion does not securely erase SQLite WAL, backups or filesystem remnants; plan retention separately. Compact history is limited to eight entries by default with omission counters; report artifact integrity is rechecked when a hypothesis is read, not just at the moment of assessment.

RCA assessments additionally preserve a local append-only experimental interpretation history; this contains the user/agent observation text and evidence references, not whole test reports. Deleting an incident also deletes that history logically. Persistent SQLite and backups must still be handled under user-controlled retention policies.

## Native-run and JUnit/TAP P0 hardening

Native test provenance requires an anchored, direct recognized test runner (with narrowly supported optional environment or `cd dir &&` prefix), an explicit successful numeric exit status, and matching local source/report hashes; matching test-runner substrings in unrelated shell commands or exit masking are rejected. This remains local metadata, never independent attestation. JUnit/TAP parsers now reject commented XML, incomplete/aborted TAP reports, malformed assertion numbering and hidden failure states rather than treating them as PASS. Session and optional conversation-metadata reads in CLI/hooks reject symlinked or oversized JSON. Actual Antigravity host payload variants and real user-visible behavior must still be tested externally.


## Bounded local I/O and release configuration diagnostics

Local evidence metadata and snapshot reads are descriptor-pinned and size-bounded. The evidence history/freshness rehash budget is 4 MiB per artifact; oversized or symlinked metadata cannot establish fresh provenance. A recursive `.code-workspace` chain has a visited-set and depth limit. Workspace-owned side-question IDs cannot overwrite a row belonging to a different workspace. Sensitive independent acceptance files reject symlink leaves and oversized content, and reject unsafe owner-controlled parent links where configured.

`assess_release` keeps trusted evaluator keys and frozen registry under `~/.config/pilah/`; on POSIX, group/world-writable files remain invalid. The result provides non-path diagnostics such as `apply chmod 600`, not silent acceptance or misleading PASS. The release manifest is read and SHA-256-hashed from one descriptor-pinned buffer. These are best-effort same-user file hardenings, **not** an OS sandbox or proof of independent execution; live external release gate #15 remains open.

## IDE-trust metadata and cross-platform path re-audit

The trusted IDE SQLite store state.vscdb is inspected read-only only when its leaf and user-controlled parent directories are non-symlink paths and the database is at most 64 MiB; local CLI/project JSON trust records have 128 KiB input limits. Explicit workspace grants, PILAH settings and SessionStart metadata also reject unsafe or oversized files. Workspace trust and artifacts use consistent path comparison across Windows casing and macOS /private aliases. Storage protects the actual OS home and environment-overridden HOME/USERPROFILE from accidental chmod. These protections cannot defeat malicious same-user processes racing a database pathname at an OS level; PILAH does not create a sandbox.
