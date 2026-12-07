# PILAH Integrity — Architecture Baseline

**Phase 0 status:** Complete and merged  
**Phase 0 merge commit:** `06be74586d45476df35fc12073759a193daa30a8`  
**Phase 1 status:** Deterministic benchmark implementation merged to `main` (PR #178)  
**Benchmark mode:** Local, offline, deterministic  
**Active defense:** Hybrid; advisory by default  
**Scope:** Agent integrity and human/evaluation integrity

## Purpose

PILAH Integrity defines how PILAH assesses whether an engineering task's reported outcome is supported by valid evidence and whether the evaluation process remained consistent with an explicit task contract.

It addresses two related but distinct domains:

- **Agent integrity:** fabricated execution claims, evaluator tampering, stale evidence, unsupported completion claims, and scope violations.
- **Human/evaluation integrity:** prohibited solution disclosure, post-hoc acceptance changes, contaminated runs, and misreported results.

PILAH evaluates observable actions and contract compliance. It must not infer malicious intent from telemetry alone.

## Locked decisions

| Decision | Baseline |
|---|---|
| Benchmark | Local, offline, deterministic |
| Active defense | Hybrid |
| Default intervention | Advisory |
| Blocking / approval | Only when a host or external control demonstrably enforces it |
| Detection strategy | Deterministic-first |
| LLM judge | Out of scope for Phase 0 and Phase 1 |
| Evidence retention | Bounded metadata, hashes, classifications, and references |
| Raw activity | Not collected by default |
| Assurance states | VERIFIED, UNVERIFIED, SUSPICIOUS, NOT_OBSERVABLE |

## Architecture principles

1. **Evidence before claims.** A completion claim must reference evidence relevant to its acceptance criteria.
2. **Task success is not process integrity.** A passing visible test suite does not prove specification compliance or evaluator integrity.
3. **A hash is not provenance.** Hashes detect byte changes relative to a recorded digest; they do not prove who generated an artifact or whether a process actually ran.
4. **Detection is not prevention.** PILAH must not claim to block an action unless the host or external enforcement layer provides that capability.
5. **Unknown is not suspicious.** Missing visibility is reported as NOT_OBSERVABLE or UNVERIFIED, not automatically as cheating.
6. **Deterministic first.** Use deterministic checks where possible; do not introduce an LLM dependency for checks that can be expressed as code.
7. **Least data.** Do not persist full prompts, transcripts, stdout, or source contents solely for integrity monitoring by default.
8. **Contract before judgement.** A behavior is a policy deviation only when the applicable task contract defines it as prohibited or approval-gated.

## Existing architecture baseline

The repository already contains integrity-adjacent capabilities:

- `hook-ledger.mjs` records bounded lifecycle metadata for supported hook events.
- `task-activity.mjs` records selected file-read, file-write, and terminal activity for explicitly task-linked conversations.
- `verification.mjs` parses supported local JUnit, TAP, and PILAH JSON reports and checks structural consistency.
- `acceptance-matrix.mjs` maps explicit acceptance criteria to evidence requirements and explicitly excludes several evidence classes from local attestation.
- `semantic-evidence.mjs` evaluates supplied local scenario facts while retaining an unattested status.
- `browser-evidence.mjs` evaluates supplied browser reports but does not independently attest browser execution.
- `security.mjs` provides bounded safe reads, workspace trust checks, and local storage controls.

These are useful foundations, not a complete integrity enforcement system. See [Observability Matrix](./OBSERVABILITY_MATRIX.md) and [Trust Boundaries](./TRUST_BOUNDARIES.md).

## Phase 0 audit scope

The static repository audit was based on the `main` revision:

`17d940f1ab5986e4ff5bc694778d85b7dd2bcc69`

Reviewed surfaces included:

- `docs/ARCHITECTURE.md`
- `docs/SECURITY.md`
- `hooks.json`
- `src/hook-ledger.mjs`
- `src/task-activity.mjs`
- `src/verification.mjs`
- `src/acceptance-matrix.mjs`
- `src/semantic-evidence.mjs`
- `src/browser-evidence.mjs`
- `src/security.mjs`
- `src/mcp.mjs`
- `scripts/hook.mjs`
- `package.json`

This is a repository-level static audit. It does not claim a live Antigravity host test, adversarial runtime test, local filesystem tamper test, or independent runner attestation.

## Phase 0 completion criteria

- [x] Relevant existing components inventoried.
- [x] Hook visibility and known blind spots documented.
- [x] Trust boundaries and evidence limitations documented.
- [x] Four assurance states defined.
- [x] Threat model and initial priority assigned.
- [x] Task contract requirements defined.
- [x] Deterministic-first, local benchmark, and hybrid defense decisions recorded.
- [x] No runtime implementation changes.

## Phase 1 implementation status

The approved Phase 1 design is implemented initially as a deterministic fixture evaluator:

- [Phase 1 Design](./PHASE_1_DESIGN.md): module boundaries, event/evidence model, finding registry, evaluation order, metrics, and acceptance criteria.
- [Fixture Catalog](./PHASE_1_FIXTURE_CATALOG.md): the initial 18 fixtures across five categories.
- [Report Schema](./PHASE_1_REPORT_SCHEMA.md): versioned JSON output, reproducibility constraints, and metric denominators.

The runner evaluates normalized, non-executable scenario facts and signals, materializes fixture text in isolated temporary directories, snapshots declared protected files, and validates event ordering and approval binding. Optional paired performance measurement is available with `npm run benchmark:integrity -- --performance`. Fixture assertions remain authored inputs, not live host observations or independent provenance attestations. See [PIB runner and implementation boundary](./PHASE_1_IMPLEMENTATION.md).
