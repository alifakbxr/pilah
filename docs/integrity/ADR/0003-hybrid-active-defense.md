# ADR 0003: Hybrid active defense

- **Status:** Accepted
- **Date:** 2026-12-07
- **Scope:** Future runtime integration

## Context

PILAH runs within the user's local development environment and depends on host-provided hook and permission capabilities. The current hook coverage is targeted and does not provide a universal interception point for every file, process, network, Git, or human action.

## Decision

Advisory is the default behavior. Approval or blocking is permitted only when a host or external enforcement mechanism demonstrably supports that action and its enforcement semantics have been validated.

PILAH must not emulate blocking by merely emitting a warning or by returning an allow decision to a native permission system.

## Consequences

- Findings can be reported even when they cannot be prevented.
- Every enforcement claim must name the enforcing component and the action coverage.
- Unsupported actions remain NOT_OBSERVABLE or advisory-only.
- Strict policy enforcement requires an external sandbox, trusted runner, or host-native permission control.
