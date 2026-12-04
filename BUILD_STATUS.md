# PILAH — source and release status

**4 December 2026 — source baseline v1.3.0 (source-only).**

**Source implementation merge:** PR [#154](https://github.com/alifakbxr/pilah/pull/154) merged as `faa941ddbc3b1062fcf965a7b20ee6b04bb184b2`. **Version/release metadata merge:** PR [#155](https://github.com/alifakbxr/pilah/pull/155) merged as `af7fdb512d7054f5a3bfdab7c84cacc162c78981`. `main` now declares source version 1.3.0.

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

## Historical source traceability\n\n- The v1.2.0 baseline passed **3/3** routine Node 24 OS jobs ([historical run](https://github.com/alifakbxr/pilah/actions/runs/47023195694)).\n- PILAH rebrand: [PR #107](https://github.com/alifakbxr/pilah/pull/107).\n- CI efficiency work: [PR #108](https://github.com/alifakbxr/pilah/pull/108).\n\n## Automated verification

| Evidence | Status | Scope |
|---|---|---|
| Full compatibility matrix | **9/9 passed** | Ubuntu/macOS/Windows × Node 22/24/26.13.1 |
| Ubuntu / Node 22 test suite | **497 passed / 0 failed** | Automated repository tests |
| Syntax and ESM compilation | **Passed across matrix** | Source and script syntax |
| Skill-routing benchmark | **Passed across matrix** | Deterministic synthetic task fixtures |
| Context-retrieval benchmark | **Passed across matrix** | Deterministic synthetic retrieval fixtures |
| Release contracts and schema drift | **Passed across matrix** | Source manifests and generated MCP schema |
| Package tarball inspection | **Passed across matrix** | Dry-run package content validation |

The exact implementation CI evidence is [workflow run #917](https://github.com/alifakbxr/pilah/actions/runs/47314379483). The version-bump release PR passed **8/9** matrix jobs; its macOS / Node 22 job remained queued when PR #155 was merged. The post-merge `main` workflow is [run #921](https://github.com/alifakbxr/pilah/actions/runs/47315996552) and is the final source-manifest confirmation.

## Remaining independent acceptance — NO-GO

| Required evidence | Current state |
|---|---|
| H01–H06 installed-host validation in Antigravity App, IDE and CLI | **Not independently verified** |
| Fresh, resumed, continued, handoff and subagent conversation behavior on the user's installed host | **Requires manual host testing** |
| Skill discovery, recommendation, host-read confirmation and actual model use | **Requires host-level evidence** |
| F01–F18 independently controlled application scenarios | **Not independently verified** |
| Matched Native/PILAH A/B benchmark with provider-reported usage and accepted outcomes | **No qualifying comparison established** |
| Independent privacy/security review | **Not independently approved** |
| Detached release approval bound to exact commit and acceptance registry | **Not supplied** |

A green CI matrix proves the tested source behavior only. It does not prove the installed Antigravity host loads hooks, selects MCP tools, injects Skills, inherits subagent state or displays the status resource as expected. The user still needs to perform the installed-host manual test.

## Release decision

**Source 1.3.0: CI-verified, source-only.**

**npmjs / GitHub Packages 1.3.0 publication: NO-GO.** The checked-in publishing workflows require independent externally controlled F01–F18 evidence, installed-host validation, privacy review, pinned trust keys and detached Ed25519 approval for the exact release commit. Do not bypass those controls or describe source CI as release authorization.

See [changelog](CHANGELOG.md), [release process](docs/RELEASE.md), [release authorization](docs/RELEASE_AUTHORIZATION.md), [host validation](docs/HOST_VALIDATION.md) and [validation backlog](docs/MAIN_VALIDATION_BACKLOG.md).
