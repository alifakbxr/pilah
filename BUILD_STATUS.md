# PILAH — source and release status

**9 December 2026 — source candidate v1.5.0 (`feat/v1.5.0-enhancements`).**

**Agent Harness P0/P1:** Runtime implementation PRs [#180–#184](https://github.com/alifakbxr/pilah/pulls?q=is%3Apr+is%3Amerged+180%2C181%2C182%2C183%2C184) and status/validation documentation PRs [#185–#187] and [#189–#191](https://github.com/alifakbxr/pilah/pulls?q=is%3Apr+is%3Amerged+185%2C186%2C187%2C188%2C189%2C190%2C191) are merged. PR #184 passed 9/9 Node 22/24/26.13.1 × Ubuntu/macOS/Windows jobs (574 tests passed, 0 failed). PR #185 and #186 post-merge checks passed 3/3 Node 24 OS jobs; PR #187 also passed its 3/3 post-merge main checks. PR #189 passed its full 9/9 cross-platform/Node matrix before merge. Its merge commit is `2a30b6f1126e57d069fb9f4c81465ff4b727dd2d`. The descendant `main` commit `8409879fde45fee1b856afe54d1c8729efc39bc1` (PR #190) subsequently passed main-push CI run [#1204](https://github.com/actions/runs/47764989540), confirming the merged tree; a separate post-merge run on the exact PR #189 merge SHA was not observed. The remaining live-host, Maker–Checker and matched benchmark gate is tracked in [issue #127](https://github.com/alifakbxr/pilah/issues/127); independent F01–F18 and privacy/security review is tracked in [issue #188](https://github.com/alifakbxr/pilah/issues/188).


**Source implementation merge:** PR [#154](https://github.com/alifakbxr/pilah/pull/154) merged as `faa941ddbc3b1062fcf965a7b20ee6b04bb184b2`. **Version/release metadata merge:** PR [#155](https://github.com/alifakbxr/pilah/pull/155) merged as `af7fdb512d7054f5a3bfdab7c84cacc162c78981`. Follow-up maintenance PR [#162](https://github.com/alifakbxr/pilah/pull/162) corrected schema-v2 compatibility and included Continue Chat heartbeat coverage; PR [#166](https://github.com/alifakbxr/pilah/pull/166) completed reset coverage for legacy predecessor settings and workspace grants. `main` remains source version 1.3.0; latest `main` commit is `c859b610aedb5bee5278e786d7256e970fe98ee7` (documentation-only PR [#191](https://github.com/alifakbxr/pilah/pull/191)). The runtime/source baseline remains `8409879fde45fee1b856afe54d1c8729efc39bc1`; main-push CI run [#1204](https://github.com/actions/runs/47764989540) passed on that exact source commit. Post-merge CI for documentation commit `c859b610aedb5bee5278e786d7256e970fe98ee7` is tracked separately and must complete before final source-baseline signoff. Independent host/benchmark validation is tracked in [#127](https://github.com/alifakbxr/pilah/issues/127); F01–F18 and privacy/security review are tracked in [#188](https://github.com/alifakbxr/pilah/issues/188).

**Automated CI:** the merged implementation passed the full **9/9** matrix across Ubuntu, macOS and Windows on Node 22, 24 and 26.13.1 ([run #917](https://github.com/alifakbxr/pilah/actions/runs/47314379483)). Ubuntu / Node 22 reported **497 tests passed, 0 failed**. Every matrix job completed successfully, including syntax validation, tests, skill-routing benchmark, context-retrieval benchmark, release-contract/schema checks and package tarball inspection.

**Registry status:** `@aliip/pilah@1.4.0` (`latest`, `stable`) on npmjs and `@alifakbxr/pilah@1.4.0` on GitHub Packages are manual maintainer publications (following earlier `1.3.1`/`1.3.2` publications). Neither manual registry publication nor the `v1.4.0` Git tag / GitHub Release satisfies the independent external release authorization gate.

## Implemented source scope

| Area | v1.5.0 source changes | Evidence boundary |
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
| Current local verification suite (`v1.5.0` trivial fast-path, file-hook SQLite guard, symlinked skill discovery, surface-aware native orchestration, P2 Coach, barrel-aware impact, incremental indexing, output filter) | **592 passed / 0 failed** | Automated repository checks, dual-era `mcp:check` (6/6), `benchmark:harness`, `edit-verify-bench`, and `check-release` |
| Live `agy` CLI `1.5.25` host & D6 checks | **H01–H08 & D6-01–D6-07 exercised** | Two-conversation Maker–Checker, Continue Chat heartbeat, hook-events privacy, and fresh-workspace isolation; 5-pair A/B benchmark ([#127](https://github.com/alifakbxr/pilah/issues/127)) and independent F01–F18 ([#188](https://github.com/alifakbxr/pilah/issues/188)) remain open |
| Ubuntu / Node 22 test suite | **497 passed / 0 failed** | Historical initial 1.3.0 matrix baseline |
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

## Latest source preflight (operator-run, 7 December 2026)

The operator refreshed the local checkout to `main` commit `8409879fde45fee1b856afe54d1c8729efc39bc1` (source version `1.3.0`) and confirmed a clean working tree, enabled PILAH 1.3.0 CLI registration, Always-On mode, and strict plugin validation with zero findings. The following local checks were reported:

| Check | Result | Evidence boundary |
|---|---|---|
| `npm run check` | **574 passed / 0 failed**; syntax validation covered 67 files | Local source checks, not installed-host acceptance |
| MCP protocol matrix | **6/6 passed**; four tools remain lazy-loaded | Local stdio protocol behavior, not model-side tool selection |
| Skill routing/catalog, context and integrity benchmarks | **Passed** | Synthetic/local fixtures, not real-world quality or token savings |
| `node scripts/check-release.mjs` | **Passed** | Release structure and source hygiene |
| `npm pack --dry-run` | **123 files; 330.7 kB packed / 1.1 MB unpacked** | Package contents only; no publication |
| `agy plugin validate --strict --json` | **Passed; zero findings** | CLI manifest validation, not proof the IDE loaded hooks |

Main-push CI run [#1204](https://github.com/actions/runs/47764989540) also completed successfully on the same commit. These results do not replace H01–H08, D6, F01–F18, the matched A/B benchmark, or independent privacy/security review.

## Remaining independent acceptance — NO-GO

| Required evidence | Current state |
|---|---|
| H01–H08 installed-host validation in Antigravity App, IDE and CLI | **Not independently verified** |
| Fresh, resumed, continued, handoff and subagent conversation behavior on the user's installed host | **Requires manual host verification** |
| Skill discovery, recommendation, host-read confirmation and actual model use | **Requires host-level evidence** |
| F01–F18 independently controlled application scenarios | **Not independently verified** |
| Matched Native/PILAH A/B benchmark with provider-reported usage and accepted outcomes | **No qualifying comparison established** |
| Independent privacy/security review | **Not independently approved** |
| Detached release approval bound to exact commit and acceptance registry | **Not supplied** |

A green CI matrix and the clean-install preflight prove source and CLI behavior only. They do not prove the installed Antigravity host invokes hooks, injects Always-On guidance, selects lazy MCP tools, inherits subagent state or displays live dashboard data. Installed-host manual acceptance is still required.

## Release decision

**Source 1.5.0 (`feat/v1.5.0-enhancements`): locally verified (592/592 checks, 6/6 dual-era `mcp:check`, strict plugin validation passed); prior `v1.4.0` published on npmjs/GitHub Packages and `v1.3.1` (`80657f2`) CI-verified.**

**Independent release authorization gate: NO-GO.** The checked-in publishing workflows require independent externally controlled F01–F18 evidence, controlled 5-pair A/B acceptance, privacy review, pinned trust keys and detached Ed25519 approval for the exact release commit. Manual registry publication (`1.3.1`) does not satisfy those external gates.

See [changelog](CHANGELOG.md), [release process](docs/RELEASE.md), [release authorization](docs/RELEASE_AUTHORIZATION.md), [host validation](docs/HOST_VALIDATION.md) and [validation backlog](docs/MAIN_VALIDATION_BACKLOG.md).
