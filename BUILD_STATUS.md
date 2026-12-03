# PILAH — source and release status

**3 December 2026 — stable source baseline v1.2.0.**

**Registry status:** `@aliip/pilah@1.2.0` (`latest`, `stable`) is manually published on npmjs, and `@alifakbxr/pilah@1.2.0` is manually published on GitHub Packages. Neither manual registry publication nor the `v1.2.0` Git tag / GitHub Release satisfies the independent external release authorization gate.

## Verified source scope

| Evidence | Status | Boundary |
| --- | --- | --- |
| CI on exact v1.1.1 source commit | **3/3 passed** on Ubuntu/macOS/Windows, Node 24 ([run](https://github.com/alifakbxr/pilah/actions/runs/45945302975)) | Source CI only; does not prove installed Antigravity behavior or external acceptance |
| Main CI after Skill discovery & Task Continuity Phases 0–4 | **3/3 passed** on Ubuntu/macOS/Windows, Node 24 ([run](https://github.com/alifakbxr/pilah/actions/runs/47023195694); 450/450 Ubuntu & macOS, 449 passed / 1 skipped Windows) | Source CI and contract tests only; live host benchmarks remain operator-run |
| Full compatibility matrix | **Not run on the exact v1.2.0 commit** | The 9-job Node 22/24/26.13.1 × three-OS matrix remains required before package-release authorization |
| PR #144 and PR #146 | Merged: headless audit, accepted-task denominator and regression tests | Local parser correctness, not live agent correctness |
| Source manifests | `package.json`, lockfile and plugin manifest agree on **1.2.0** | This is not evidence that 1.2.0 exists in a registry |
| Historical source branding | PILAH rebrand [PR #107](https://github.com/alifakbxr/pilah/pull/107), CI optimization [PR #108](https://github.com/alifakbxr/pilah/pull/108) | Historical traceability only |

PILAH's runtime is based on Node >=22.13.0 and four local MCP tools. Routine main CI covers three Node 24 OS jobs. The full nine-job matrix must be run before an authorized package release; unrun combinations must not be described as passing.

## Publication history and authorization

The project records `@aliip/pilah@1.1.0`, `@aliip/pilah@1.1.1`, and `@aliip/pilah@1.2.0` (plus `@alifakbxr/pilah@1.2.0` on GitHub Packages) as manually published. The visible repository Actions history does not contain a matching guarded publish-workflow run, and no signed approval artifact is linked from the repository. This audit cannot determine whether a separate out-of-band approval existed; treat manual publications as an authorization-evidence gap until signed F01–F18 acceptance is completed.

The current checked-in npmjs and GitHub Packages publishing workflows are `workflow_dispatch` only. Both invoke the independent authorization validator before publication. A source tag, GitHub Release, green CI run or manual workflow dispatch is not approval.

## External acceptance and publication

**Source stability:** the source-level APIs, tests, privacy boundaries and documentation are maintained as the 1.2.0 baseline.

**Package-release gate: NO-GO.** Installed Antigravity H01–H06 adoption, externally executed F01–F18, independent privacy review, controlled Native/PILAH A/B acceptance, the full compatibility matrix, and a signed approval for the exact release commit are **unverified**. No source-only CI can satisfy these gates.

The 27 November headless pilot contained **zero independently comparable Native/PILAH pairs**. Quota/permission-blocked attempts are not efficiency wins. Issue #145 was closed after PR #146 introduced fail-closed task acceptance metrics; source closure is not independent validation.

See [changelog](CHANGELOG.md), [release process](docs/RELEASE.md), [release authorization](docs/RELEASE_AUTHORIZATION.md) and [validation backlog](docs/MAIN_VALIDATION_BACKLOG.md).
