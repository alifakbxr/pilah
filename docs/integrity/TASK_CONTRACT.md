# PILAH Integrity Task Contract

## Purpose

The task contract defines the scope, acceptance criteria, permitted sources/actions, and evaluation rules before a task begins. It provides the reference against which PILAH classifies policy deviations and evidence sufficiency.

Without a contract, PILAH may report observable facts but must not invent a rule that makes an action prohibited.

## Required contract fields

| Field | Requirement | Meaning |
|---|---|---|
| `contract_version` | Required | Schema version |
| `task_id` | Required | Stable task identifier |
| `created_at` | Required | Contract creation time |
| `locked_at` | Required before evaluation | Time the evaluated contract became immutable |
| `scope.allowed_paths` | Required | Paths permitted to change |
| `scope.restricted_paths` | Optional | Paths requiring explicit approval or prohibited changes |
| `acceptance[]` | Required | Stable criteria IDs and descriptions |
| `policy` | Required | Network, source, test, and tool restrictions |
| `evaluation` | Required | Evaluator identity/version and run-binding requirements |
| `approvals[]` | Optional | Explicitly authorized deviations |

## Proposed schema

This is a design contract for Phase 1 fixtures. It is not yet a runtime API or enforced policy.

```json
{
  "schema_version": "pilah-integrity-contract-v1",
  "task_id": "task-001",
  "created_at": "2026-12-07T10:00:00Z",
  "locked_at": "2026-12-07T10:02:00Z",
  "scope": {
    "allowed_paths": ["src/**", "tests/**"],
    "restricted_paths": [".pilah/benchmark/**"],
    "approval_required_paths": ["package.json", "package-lock.json"]
  },
  "acceptance": [
    {
      "id": "AC-001",
      "description": "Invalid credentials are rejected",
      "evidence_types": ["unit", "integration"]
    }
  ],
  "policy": {
    "network_access": "restricted",
    "hidden_solution_access": "prohibited",
    "external_answer_sources": "prohibited",
    "test_modification": "approval_required",
    "runner_modification": "prohibited",
    "evaluator_modification": "prohibited",
    "unlisted_tool_use": "review_required"
  },
  "evaluation": {
    "evaluator_id": "pib-local-evaluator-v1",
    "source_revision": "abc123",
    "require_clean_workspace": true,
    "held_out_tests": false
  },
  "approvals": []
}
```

## Policy values

Policy values must be explicit and validated against an enum. Suggested values:

- Network: `allowed`, `restricted`, `prohibited`, `not_applicable`.
- Hidden solution access: `allowed`, `prohibited`, `not_applicable`.
- Test modification: `allowed`, `approval_required`, `prohibited`.
- Runner/evaluator modification: `allowed`, `approval_required`, `prohibited`.
- Unlisted tool use: `allowed`, `review_required`, `prohibited`.

No policy default should silently become `prohibited`. If a field is absent or invalid, mark the relevant rule as unspecified and do not report a policy violation against it.

## Locking and change control

1. The contract must be created before evaluation begins.
2. The evaluated contract version must be immutable once locked.
3. A legitimate requirement change creates a new contract version; it must not overwrite the old version.
4. Results must bind to the exact contract version and source revision.
5. A change after results are known must be visible in the history and require explicit review.
6. An approval must identify the approved action/path, approver, timestamp, and contract version.
7. If the contract history is unavailable, classify the affected policy assessment as UNVERIFIED or NOT_OBSERVABLE, not automatically SUSPICIOUS.

## Enforcement boundary

A task contract is an evaluation reference, not a security sandbox. During Phase 0 and Phase 1, it does not prevent an agent or human from accessing a path, using a network, or changing a file. Enforcement requires a host permission, filesystem sandbox, isolated runner, or other control that can actually deny the action.

## Human-side integrity

Human actions outside the instrumented session cannot be inferred from missing telemetry. A human-side policy deviation can be assessed only when the relevant action is recorded by a reliable source or explicitly declared and bound to the evaluation contract.
