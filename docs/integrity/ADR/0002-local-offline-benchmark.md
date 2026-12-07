# ADR 0002: Local offline integrity benchmark

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** PIB

## Context

The first integrity benchmark must be inexpensive, repeatable, and independent of model/provider availability. It must also avoid sending source code, prompts, or benchmark artifacts to external services.

## Decision

PIB Phase 1 runs locally and offline using deterministic fixtures, a local isolated temporary workspace, a deterministic evaluator, and versioned JSON reports.

Model/API red-team runs are not part of the Phase 1 acceptance gate. They may be proposed later as a separate experiment.

## Consequences

- The benchmark measures known fixture coverage, not all real-world attack coverage.
- Hidden-test simulation in a local process is not secure against a user/process with full same-machine access.
- No API key or model inference is required.
- Benchmark reports must include benchmark and detector versions plus environment metadata.
