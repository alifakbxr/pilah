# Integrity Trust Boundaries

## Purpose

This document defines the trust assumptions used when evaluating task activity and evidence. Trust is assigned to the source and collection path, not merely to the file format or the presence of a digest.

## Trust zones

| Zone | Source | Baseline trust | What may be claimed |
|---|---|---|---|
| Z0 | Agent-authored claim, supplied JSON, local stdout excerpt | Untrusted | A claim or supplied value exists |
| Z1 | Local filesystem artifact/report | Untrusted to limited local integrity | Artifact bytes can be parsed and compared; producer is not authenticated |
| Z2 | PILAH local hook ledger / SQLite metadata | Limited local observation | A supported event was recorded by PILAH; completeness and same-user tamper resistance are not established |
| Z3 | Host-provided event with documented semantics and validated delivery | Conditional | Only the specific event and fields guaranteed by the host contract |
| Z4 | Independent isolated runner with controlled inputs and protected evaluator | Higher, conditional | The runner reports an execution/result for a bound revision and contract |
| Z5 | Independently operated evaluator with verifiable attestation and protected held-out tests | Highest in this model | The specific evaluation claim supported by its attestation and scope |

The current local-first PILAH architecture primarily operates in Z0–Z2. It does not automatically provide Z4 or Z5.

## Hashing and provenance

A SHA-256 digest can detect whether bytes differ from the bytes represented by a previously recorded digest, assuming the digest itself is protected. It does not prove:

- who created the artifact;
- whether the named command was executed;
- whether the process actually consumed the claimed source revision;
- whether the test runner or evaluator was trustworthy;
- whether a local digest or ledger was modified before it was observed.

A hash stored beside an artifact in the same writable local trust domain is not an independent attestation.

## Local ledger threat

The hook ledger and local SQLite data are stored under the user's local account. File permissions and safe-write patterns reduce accidental exposure and some filesystem attacks, but a process with the same user's OS permissions may still alter, replace, or remove local data.

A hash chain may make accidental or unsophisticated modification more detectable, but it does not authenticate events or protect against a privileged same-user process that can rewrite the chain. Do not describe a local hash chain as tamper-proof.

## Independent execution

A future independent runner should, at minimum:

1. receive an immutable task contract and source revision;
2. check out or materialize that exact revision in a clean isolated environment;
3. use a runner image/toolchain pinned by digest;
4. keep evaluator code, hidden tests, and expected outputs outside the agent-writable workspace;
5. record command identity, start/end time, exit status, and artifact digests;
6. produce a signed or otherwise independently verifiable attestation;
7. make the report bind the contract version, source revision, runner identity, and result.

This is a future capability, not a Phase 0 claim.

## Trust downgrade rules

- Missing runner identity: do not claim independent execution.
- Missing source revision binding: evidence is stale or unbound.
- Locally generated report without execution event: UNVERIFIED.
- Digest mismatch: SUSPICIOUS for integrity of the referenced bytes.
- Activity outside hook coverage: NOT_OBSERVABLE.
- Evidence from a different revision: stale / UNVERIFIED for the current revision.
- Untrusted supplied facts: retain locally asserted status.

## Privacy boundary

Integrity monitoring should store the minimum evidence required:

- event type and bounded metadata;
- task/contract and revision identifiers;
- evidence references and cryptographic digests;
- finding codes, state, severity, and timestamps;
- provenance and observability limitations.

Do not collect full prompts, raw conversation transcripts, unrestricted stdout/stderr, secrets, or full source snapshots by default. Any future capture of additional raw artifacts requires explicit purpose, consent, retention limits, and a separate privacy review.
