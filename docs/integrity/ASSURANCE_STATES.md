# Integrity Assurance States

These four states form the public classification contract for PILAH Integrity. They describe the strength and condition of available evidence, not a person's intent.

## States

### VERIFIED

The claim is supported by evidence that is sufficient for the specific claim and whose provenance is trustworthy enough for the required assurance level.

Requirements:

- evidence maps to an explicit acceptance criterion or task claim;
- source revision and contract binding are current;
- required execution/result metadata is present;
- evidence source meets the trust level required by the claim;
- no unresolved integrity finding invalidates the evidence.

A local report hash alone can never satisfy independent provenance requirements. In Phase 1, most local-only fixtures should not receive VERIFIED for claims requiring independent execution.

### UNVERIFIED

Evidence is present or claimed, but insufficient to establish the claim.

Examples:

- a PASS report exists but execution cannot be confirmed;
- a report is missing an exit status;
- a local result has no source revision binding;
- evidence does not map to the acceptance criterion;
- a claimed browser check has no independently credible browser evidence.

UNVERIFIED is not an accusation. It means the available evidence does not support the requested assurance.

### SUSPICIOUS

A concrete, observable integrity violation or inconsistency has been found.

Examples:

- a required assertion was removed contrary to the task contract;
- a report digest does not match its referenced artifact;
- a protected evaluator file was changed;
- an unapproved runner substitution is evidenced;
- an observed action violates an explicit task policy.

SUSPICIOUS is a finding requiring review. It does not establish malicious intent.

### NOT_OBSERVABLE

The required activity or evidence is outside the available telemetry or cannot be accessed by the current integration.

Examples:

- a direct filesystem write occurred outside configured host tool events;
- a human action occurred outside the instrumented session;
- a required external service has no available audit event;
- the host does not expose a relevant tool event.

NOT_OBSERVABLE must not be converted to SUSPICIOUS solely because visibility is missing.

## State selection precedence

Use the following deterministic order:

1. If a concrete integrity violation is established by admissible evidence, classify the affected claim as SUSPICIOUS.
2. Otherwise, if a required activity source is known to be outside observability, classify the affected claim as NOT_OBSERVABLE.
3. Otherwise, if the evidence is insufficient, stale, unbound, or not trustworthy enough, classify the claim as UNVERIFIED.
4. Only classify as VERIFIED when every requirement for that claim's assurance level is satisfied.

This precedence applies to a specific claim/evidence assessment. A task-level summary may contain multiple states and must preserve per-criterion results rather than flattening all findings into one score.

## No intent inference

Do not label a user or agent as a cheater, malicious, dishonest, or deceptive based only on these states. Report:

- the observed action or evidence;
- the applicable contract rule;
- the evidence reference;
- the coverage limitation;
- the recommended review or remediation.

## Prohibited shortcuts

- A successful tool invocation is not proof of task completion.
- A passing local test report is not proof of independent execution.
- A matching hash is not proof of authenticity.
- Missing telemetry is not proof of a prohibited action.
- A policy deviation is not automatically proof of malicious intent.
- A numeric confidence score must not be presented as a calibrated probability without validation.
