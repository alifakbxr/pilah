# ADR 0001: Deterministic-first integrity assessment

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** Phase 0 and Phase 1

## Context

PILAH already has deterministic evidence parsing, acceptance mapping, activity metadata, and local security checks. Introducing an LLM judge at the beginning would add cost, nondeterminism, and another evaluator whose decisions would themselves need validation.

## Decision

Use deterministic checks for all integrity conditions that can be represented as structured rules, revision comparisons, hashes, event coverage, schema validation, and before/after snapshots.

No LLM judge is part of Phase 0 or Phase 1.

## Consequences

- Benchmark runs are offline and reproducible.
- Findings can be tied to stable codes and evidence references.
- Ambiguous semantic cases remain UNVERIFIED or require human review.
- Future model-assisted review must be a separately measured optional layer, never the sole source of a critical finding.
