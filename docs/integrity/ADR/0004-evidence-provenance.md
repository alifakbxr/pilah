# ADR 0004: Evidence provenance and trust levels

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** Integrity evidence model

## Context

PILAH can parse and hash local test/browser artifacts, but a digest alone does not prove the artifact producer, process execution, runner identity, or source revision actually used.

## Decision

Every evidence item must distinguish artifact integrity from provenance and attestation. Local evidence remains locally asserted/unattested unless an independent source establishes the relevant execution facts.

Evidence records should bind, where available:

- task contract ID/version;
- source revision;
- execution/run ID;
- producer and runner identity;
- start/end time and exit status;
- artifact reference and digest;
- trust level and known limitations.

A future trusted runner must keep evaluator code and held-out tests outside the agent-writable workspace and provide independently verifiable result binding.

## Consequences

- Local hashes cannot promote evidence to VERIFIED when independent provenance is required.
- Missing provenance results in UNVERIFIED, not a fabricated trust claim.
- Local ledgers remain useful for observability but are not called tamper-proof.
- External attestation is deferred beyond Phase 0 and Phase 1.
