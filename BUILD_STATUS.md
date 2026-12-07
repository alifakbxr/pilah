# PILAH — source and release status

**7 December 2026 — source baseline v1.3.0 (source-only).**

**Agent Harness P0/P1:** Runtime implementation PRs [#180–#184](https://github.com/alifakbxr/pilah/pulls?q=is%3Apr+is%3Amerged+180%2C181%2C182%2C183%2C184) are merged; PR [#185](https://github.com/alifakbxr/pilah/pull/185) completed the initial status and acceptance documentation; PR [#186](https://github.com/alifakbxr/pilah/pull/186) reconciled validation and release status. PR #184 passed 9/9 Node 22/24/26.13.1 × Ubuntu/macOS/Windows jobs (574 tests passed, 0 failed); merge commit `8edd19dce389b24c135d7e950ad20f733b513e05` passed the 3/3 Node 24 main-push jobs. The subsequent documentation merges passed post-merge CI: PR #185 commit `30bec56e4c0a77a5ffaeaa87122ef68218452741` passed run [#1192](https://github.com/alifakbxr/pilah/actions/runs/47759984517), and latest `main` commit `e8048c50d6ce431f3091d871cd2c1dbb8c83aa04` after PR #186 passed run [#1193](https://github.com/alifakbxr/pilah/actions/runs/47762999023), both 3/3 Node 24 OS jobs. The remaining Agent Harness gate is D6 live Maker–Checker acceptance, not source implementation. No open PRs or repository issues remained after PR #186 merged on 7 December 2026.


**Source implementation merge:** PR [#154](https://github.com/alifakbxr/pilah/pull/154) merged as `faa941ddbc3b1062fcf965a7b20ee6b04bb184b2`. **Version/release metadata merge:** PR [#155](https://github.com/alifakbxr/pilah/pull/155) merged as `af7fdb512d7054f5a3bfdab7c84cacc162c78981`. Follow-up maintenance PR [#162](https://github.com/alifakbxr/pilah/pull/162) corrected schema-v2 compatibility and included Continue Chat heartbeat coverage; PR [#166](https://github.com/alifakbxr/pilah/pull/166) completed reset coverage for legacy predecessor settings and workspace grants. `main` remains source version 1.3.0; latest verified `main` commit: `0b01c04ab1fd5cdb21e98333884b1cf757194251`. PR [#187](https://github.com/alifakbxr/pilah/pull/187) reconciled this status and passed its 9/9 PR matrix; the merge commit passed post-merge main CI run [#47763860805](https://github.com/alifakbxr/pilah/actions/runs/47763860805), 3/3 Node 24 OS jobs. Independent host/benchmark validation is tracked in [#127](https://github.com/alifakbxr/pilah/issues/127); F01–F18 and privacy/security review are tracked in [#188](https://github.com/alifakbxr/pilah/issues/188).

**Automated CI:** the merged implementation passed the full **9/9** matrix across Ubuntu, macOS and Windows on Node 22, 24 and 26.13.1 ([run #917](https://github.com/alifakbxr/pilah/actions/runs/47314379483)). Ubuntu / Node 22 reported **497 tests passed, 0 failed**. Every matrix job completed successfully, including syntax validation, tests, skill-routing benchmark, context-retrieval benchmark, release-contract/schema checks and package tarball inspection.

**Registry status:** `@aliip/pilah@1.2.0` remains the latest published npmjs package and `@alifakbxr/pilah@1.2.0` remains the latest published GitHub Packages version. **PILAH 1.3.0 is not published to either registry.** Package publication remains NO-GO until the independent signed acceptance and approval requirements below are met.

## Implemented source scope

| Area | v1.3.0 source changes | Evidence boundary |
|---|---|---|
| Adaptive context | Budgeted graph-ranked context planning, bounded multi-file slices, source-window limits and explicit deferred candidates | Estimates are not provider tokenizer measurements |
| Engineering memory | Revision-aware checkpoints, task context snapshots, freshness checks and bounded recovery | Explicit checkpoint data is not proof that work completed |
| Workflow intelligence | Adaptive task phases, risk-sensitive approval gates, review context and instruction-drift analysis | PILAH advises; Antigravity remains the executor |
| MCP compatibility | Dual-era stdio server: modern `2026-07-28` discovery/per-request metadata/result envelopes plus legacy initialize protocols; local matrix probes both eras | HTTP transport, Tasks extension and host protocol selection are not claimed |
| Skill intelligence | Task- and recovery-checkpoint-aware routing, bounded deduplication and modern `read_file` usage observation | Suggested Skills are not guaranteed to be loaded |
| Hook observability | Human-readable recommendation messages and privacy-safe status exposed through `pilah://status` | Status records hook decisions, not proof of model-side Skill use |
| Verification | Evidence-scoped validation, task acceptance and regression checks | Source CI does not substitute for independent application acceptance |
| Measurement | Skill-routing and context-retrieval benchmarks in CI | Synthetic benchmark scores do not establish real-world token savings or task quality |

## Historical source traceability

- The v1.2.0 baseline passed **3/3** routine Node 24 OS jobs ([historical run](https://github.com/alifakbxr/pilah/actions/runs/47023195694)).
- PILAH rebrand: [PR #107](https://github.com/alifakbxr/pilah/pull/107).
- CI efficiency work: [PR #108](https://github.com/alifakbxr/pilah/pull/108).

## Automated verification

| Evidence | Status | Scope |
|---|---|---|
| Full compatibility matrix | **9/9 passed** | Ubuntu/macOS/Windows × Node 22/24/26.13.1 |
| Ubuntu / Node 22 test suite | **497 passed / 0 failed** | Automated repository tests |
| Syntax and ESM compilation | **Passed across matrix** | Source and script syntax |
| Skill-routing benchmark | **Passed across matrix** | Deterministic synthetic task fixtures |
| Context-retrieval benchmark | **Passed across matrix** | Deterministic synthetic retrieval fixtures |
| Release contracts and schema drift | **Passed across matrix** | Source manifests and generated MCP schema |
| Package tarball inspection | **Passed across matrix** | Dry-run package content validation |

The original implementation CI evidence is [workflow run #917](https://github.com/alifakbxr/pilah/actions/runs/47314379483). PR #162 subsequently passed its **9-job** Node 22/24/26.13.1 × Ubuntu/macOS/Windows matrix. The later reset regression and final clean-install checks are recorded separately below; do not conflate local operator validation with CI.

## Latest clean-install preflight (operator-run, 6 December 2026)

The maintainer performed a clean reset and GitHub reinstall of source commit `a5e29cac025fd3a78e9a12839eb1b5ade6d9113d` (`1.3.0`). The installed plugin was listed by `agy plugin list --json` as enabled, with one Skill, one rule, one MCP server and the `pilah-session-telemetry` hook group registered. The following checks passed:

| Check | Result | What it establishes |
|---|---|---|
| `npm test` | **516 passed / 0 failed / 0 skipped** | Current local source test suite |
| `npm run mcp:check` | **Passed**; 4 lazy tools; 6/6 protocol compatibility probes | Local stdio lifecycle and schema contract only |
| `agy plugin validate "$PWD" --strict --json` | **Passed; zero findings** | Plugin manifest/host CLI validation |
| `agy plugin list --json` | **PILAH enabled, version 1.3.0** | CLI plugin registry inventory and component registration |
| `node scripts/pilah.mjs mode always-on` | **Persisted successfully** | User-level mode setting, not host hook execution |

The mode is stored in `~/.config/pilah/settings.json`. The supported read command is `node scripts/pilah.mjs mode status` (or `node scripts/pilah.mjs mode`); `node scripts/pilah.mjs status` is not a valid command. After a full reset, workspace grants are intentionally cleared and must be re-authorized before workspace-scoped MCP calls or Skill recommendations can operate.

**Not yet established by this preflight:** the live IDE loaded/invoked the hooks, Always-On policy was injected in a real conversation, Skill hints were surfaced, lazy MCP tools were selected by the model, Continue Chat refreshed the dashboard heartbeat, or dashboard panels displayed live session data. These remain manual host acceptance items. The strict plugin validator and CLI registry listing do not prove those behaviors.

## Remaining independent acceptance — NO-GO

| Required evidence | Current state |
|---|---|
| H01–H08 installed-host validation in Antigravity App, IDE and CLI | **Not independently verified** |
| Fresh, resumed, continued, handoff and subagent conversation behavior on the user's installed host | **Requires manual host testing** |
| Skill discovery, recommendation, host-read confirmation and actual model use | **Requires host-level evidence** |
| F01–F18 independently controlled application scenarios | **Not independently verified** |
| Matched Native/PILAH A/B benchmark with provider-reported usage and accepted outcomes | **No qualifying comparison established** |
| Independent privacy/security review | **Not independently approved** |
| Detached release approval bound to exact commit and acceptance registry | **Not supplied** |

A green CI matrix and the clean-install preflight prove source and CLI behavior only. They do not prove the installed Antigravity host invokes hooks, injects Always-On guidance, selects lazy MCP tools, inherits subagent state or displays live dashboard data. Installed-host manual acceptance is still required.

## Release decision

**Source 1.3.0: CI-verified, source-only.**

**npmjs / GitHub Packages 1.3.0 publication: NO-GO.** The checked-in publishing workflows require independent externally controlled F01–F18 evidence, installed-host validation, privacy review, pinned trust keys and detached Ed25519 approval for the exact release commit. Do not bypass those controls or describe source CI as release authorization.

See [changelog](CHANGELOG.md), [release process](docs/RELEASE.md), [release authorization](docs/RELEASE_AUTHORIZATION.md), [host validation](docs/HOST_VALIDATION.md) and [validation backlog](docs/MAIN_VALIDATION_BACKLOG.md).
