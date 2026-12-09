# PILAH — independent validation backlog

**Updated 9 December 2026 for source candidate v1.5.0 (`feat/v1.5.0-enhancements`).** This page records evidence that **cannot** be substituted by a green CI build, issue closure, assistant interpretation, or a locally generated report. Historical issue closures were often **deferred/superseded**, not independent acceptance.

## Agent Harness P0/P1 source status

The P0/P1 runtime implementation is merged in `main` through PRs [#180–#184](https://github.com/alifakbxr/pilah/pulls?q=is%3Apr+is%3Amerged+180%2C181%2C182%2C183%2C184); PRs [#185–#187] and [#189–#190](https://github.com/alifakbxr/pilah/pulls?q=is%3Apr+is%3Amerged+185%2C186%2C187%2C188%2C189%2C190) reconciled the status, validation backlog, and issue tracking links. PR #184 passed the full 9-job Node 22/24/26.13.1 × Ubuntu/macOS/Windows matrix (574 tests passed, 0 failed). PR #186 passed all 9 matrix jobs and its merge commit passed post-merge CI run [#1193](https://github.com/actions/runs/47762999023), 3/3 Node 24 OS jobs. PR #187 passed post-merge CI run [#47763860805](https://github.com/actions/runs/47763860805), 3/3 Node 24 OS jobs. PR #189 passed its 9-job cross-platform/Node matrix and merged as `2a30b6f1126e57d069fb9f4c81465ff4b727dd2d`. Its descendant `main` commit `8409879fde45fee1b856afe54d1c8729efc39bc1` (PR #190) passed main-push CI run [#1204](https://github.com/actions/runs/47764989540), validating the merged tree; a separate post-merge run on the exact PR #189 merge SHA was not observed. The current live-host and benchmark gate is tracked in [issue #127](https://github.com/alifakbxr/pilah/issues/127); independent F01–F18 application acceptance and privacy/security review are tracked in [issue #188](https://github.com/alifakbxr/pilah/issues/188). Both issues remain open.

The remaining Agent Harness gate is **D6 live Maker–Checker host acceptance**, documented as D6-01–D6-07 in [HOST_VALIDATION.md](HOST_VALIDATION.md). This is intentionally separate from the broader H01–H08, F01–F18, security/privacy, A/B and package-publication gates below.

## What source tests establish

- The local implementation compiles and is covered by automated Node tests, security regressions and MCP stdio contract checks.
- Routine `main` CI exercises Ubuntu, macOS and Windows on Node 24 (3/3 jobs); a full 9-job cross-platform/Node matrix is separately dispatchable.
- The read-only headless audit and A/B evaluator classify blocked or incomplete captures without claiming work was completed.
- Historical stockroom PHP syntax checks are **not** HTTP/DB/browser acceptance.

## Remaining independent checks

| ID | Required verification | Current state |
| --- | --- | --- |
| H01–H08 | Install exact PILAH candidate in a real Antigravity IDE/CLI, validate tool discovery/selection, denied workspaces, zero-call control, Always-On policy/Skill guidance, Continue Chat heartbeat, parent/subagent traces and restart behavior | **Not independently verified** |
| F01–F18 | Independently controlled real HTTP/DB/browser scenarios including negative permissions, ledger correctness, retries, concurrency and stale-build controls | **Not independently verified** |
| A/B | At least five counterbalanced matched Native/PILAH trials per variant, same snapshot/model/effort/permissions, provider-reported token usage and independently accepted outcomes | **No comparable pair established** |
| Security/privacy | Independently review stored artifacts, source provenance, workspace boundaries and exposed secrets | **Not independently approved** |
| Package publication | Sign exact commit and evidence manifest with independent authority; verify approved registry artifacts after guarded workflows run | **NO-GO** |

The 7 December operator preflight confirms source checkout `main` at runtime baseline `8409879fde45fee1b856afe54d1c8729efc39bc1` (version `1.3.0`), clean working tree, enabled CLI registration, Always-On mode, strict plugin validation with zero findings, `npm run check` (574 passed / 0 failed), MCP protocol matrix (6/6), synthetic skill-routing/context/integrity benchmarks, release check and package dry-run. This supersedes the 6 December preflight (516 tests). It does not complete H01–H08: live hook invocation, model-side lazy tool selection, dashboard heartbeat, and actual Skill guidance remain unverified. The docs-only PR #191 is merged as `c859b610aedb5bee5278e786d7256e970fe98ee7`; its post-merge CI is tracked separately. See [host validation](HOST_VALIDATION.md) and [build status](../BUILD_STATUS.md).

See [host validation](HOST_VALIDATION.md), [headless auditing](HEADLESS_CAPTURE_AUDIT.md), [release authorization](RELEASE_AUTHORIZATION.md) and [release process](RELEASE.md).

## Benchmark evidence boundary

The 27 November headless pilot is a **historical failure-case record**, not a token-savings experiment:

- #01: terminal model errors with no usable output.
- #02: both variants reported SUCCESS but command permissions were denied.
- #03: Native returned a response (118,792 total reported tokens); PILAH returned an empty response with denied MCP action and error step (59,332 reported tokens).
- #04: Native reached quota at 65,550 reported tokens; no matched PILAH capture.
- An IDE smoke test did observe targeted PILAH MCP use, but this was outside the matched CLI benchmark.

The accepted-task evaluator intentionally reports `null` for an unverified completed-task median. Historical quota screenshots, internal token estimates and incomplete tool calls cannot be counted as efficiency gains.

## Release checklist

- [ ] Run source `npm run check`, `node scripts/check-release.mjs` and package hygiene on the exact release commit.
- [ ] Complete the full 9-job Node/OS matrix for the release candidate.
- [ ] Capture real installed-host H01–H08 acceptance with source/permission attestation.
- [ ] Complete independently signed F01–F18 and privacy review.
- [ ] Obtain accepted Native/PILAH A/B results or explicitly report savings as not measured.
- [ ] Obtain detached approval bound to the exact approved release commit and registry digest.
- [ ] Publish through gated workflows and independently verify registry versions.

Nothing in this checklist is automatically satisfied by bumping the version to 1.5.0. `main` CI is a necessary source-quality check, not an independent external release certificate.
