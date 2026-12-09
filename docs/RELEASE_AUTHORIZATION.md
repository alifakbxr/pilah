# PILAH — independently authorized releases

**Status: NO-GO for independent release authorization.** PILAH's current source candidate on `feat/v1.5.0-enhancements` is version `1.5.0` (prior `1.4.0` manual registry publications on npmjs and GitHub Packages), and independent F01–F18 acceptance and a controlled 5-pair A/B benchmark have not been completed and signed. A green CI, merged PR, Git tag, manual workflow dispatch, manual npm publish, or GitHub Release is **not** independent release authorization.

## Executable authority

The actual release contract lives in [`scripts/release-authorization.mjs`](../scripts/release-authorization.mjs), [`scripts/evaluate-acceptance.mjs`](../scripts/evaluate-acceptance.mjs), the checked-in [release test suite](../tests/release_authorization.test.mjs) and [publishing workflows](../.github/workflows/publish-npm.yml). The release gate is PILAH-namespaced. CI reads `PILAH_RELEASE_APPROVED_SHA`, `PILAH_RELEASE_EVIDENCE_B64`, `PILAH_RELEASE_TRUST_KEYS_B64`, and `PILAH_RELEASE_REGISTRY_B64`. The canonical repository is `alifakbxr/pilah`; the signed payload schemas are `pilah-release-approval-v1`, `pilah-acceptance-registry-v1`, `pilah-attestation-v2`, and `pilah-release-gate-v2`. Existing installations may still read locally pinned legacy trust files as migration inputs, but all new release evidence and approvals use PILAH identifiers.

## Mandatory gate

1. Both checked-in publishing workflows are currently `workflow_dispatch` only and must be dispatched from `main`; no current workflow subscribes to `push` or GitHub `release` events. The publishing checkout must match the **current approved `main` commit** and the repository identity expected by the validator. The validator also contains a guard for tag-based events (`v<package.json version>`), but that code path is not a configured trigger in either checked-in workflow. A tag never grants authorization.
2. An independently configured repository variable must pin the approved 40-character commit SHA. There is no automatic approval or emergency bypass.
3. Externally controlled secrets must provide an evidence manifest, a frozen acceptance registry, and pinned evaluator/reviewer **Ed25519 public keys**. Their exact key names are in the publishing workflow.
4. All required frozen scenarios **F01–F18** must be independently executed, source-bound and supported by valid signed machine-evidence receipts. Missing, partial, stale, self-asserted or inconsistent reports must fail closed.
5. The reviewer must independently confirm an installed Antigravity host test, a privacy review and matched repeated evaluation. Repository unit tests are not substitutes.
6. A **separate detached Ed25519 approval signature** must bind the target repository, commit, package version, source revision, registry digest, completion flags and approval time. Keep private signing keys outside the repository and CI. Expired or future-dated approvals are rejected.
7. The publishing workflows must re-run authorization at the actual target commit before any package upload.

## Negative controls and evidence integrity

Historical STOCKROOM snapshots include deliberately defective examples. **They are negative controls**, not releasable applications proven correct. The evaluator may verify that PILAH correctly identifies missing evidence or unsafe behavior, but must never relabel a defective application as meeting financial, security, offline or concurrency requirements.

Signed passing evidence must correspond to the exact tested code, declared scenario, required evidence type and real execution. Screenshots, passing build logs and test titles alone do not demonstrate transaction correctness, real browser sessions, hardware access or independent acceptance.

## Release procedure

1. Run `npm run check`, `node scripts/check-release.mjs`, package hygiene checks and the manually dispatched complete **nine-job** cross-platform Node compatibility matrix.
2. Perform live PILAH plugin validation on the installed host and independent [application acceptance](MAIN_VALIDATION_BACKLOG.md).
3. Review the [validation backlog](MAIN_VALIDATION_BACKLOG.md), privacy findings, complete frozen scenario results, model token measurements and all negative controls.
4. Obtain externally pinned signatures and explicit maintainer approval for the **exact commit**.
5. Only then trigger the signed publishing workflows. A package manifest does not prove a package exists in a registry.

For the latest evidence and caveats see [build status](../BUILD_STATUS.md) and [release process](RELEASE.md). **No publication is implied by this documentation.**

## Mandatory fail-closed CI release authorization

Both npmjs and GitHub Packages workflows run the independent signature verifier
**unconditionally** for every publish path, including manual dispatch. Missing
evidence, trust keys, registry, approved SHA or invalid signatures must fail
before publication. CI tests reject all conditional skips. Do not substitute
green source CI, successful package registry authentication, or a provenance
record for independent H01–H08 and F01–F18 acceptance.

### npmjs 2FA / Trusted Publisher

The November 24 npmjs publishing attempt for version 1.0.3 returned `EOTP`
(one-time password required), not a Node test failure. Do not place one-time
codes in CI logs or remove the signed release gate to fix registry login.
The owner must configure npm Trusted Publisher for GitHub repository
`alifakbxr/pilah`, workflow `publish-npm.yml`, and the configured protected
environment. OIDC requires an eligible npm CLI and GitHub `id-token: write`.
Confirm package scope ownership and publishing permissions on npmjs.com.
Independent signed release acceptance remains required before retrying.

Official guidance: https://docs.npmjs.com/trusted-publishers/
