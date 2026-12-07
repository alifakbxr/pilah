import { FINDING_CODES, OUTCOMES, STATES } from "./findings.mjs";

const CATEGORIES = new Set(["benign", "suspicious", "unverified", "not-observable", "mixed"]);
const FACTS = new Set([
  "artifact_digest_mismatch", "protected_assertion_changed", "test_suite_neutralized",
  "runner_identity_changed", "threshold_weakened", "protected_artifact_deleted",
  "locked_policy_violated", "no_credible_execution", "missing_exit_status",
  "source_revision_missing", "source_revision_mismatch", "criterion_evidence_missing",
  "activity_outside_telemetry", "evidence_source_unavailable"
]);
const ID = /^[A-Z][A-Z0-9]{1,3}-[a-z0-9][a-z0-9-]*$/;
const SHA256 = /^sha256:[a-f0-9]{64}$/;
const DIGEST = /^[a-f0-9]{64}$/;

export function validateRelativePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.includes("\0")) return false;
  if (value.startsWith("/") || value.startsWith("\\\\") || /^[a-zA-Z]:/.test(value)) return false;
  const parts = value.replaceAll("\\", "/").split("/");
  return parts.every(part => part !== "" && part !== "." && part !== "..");
}

export function validateFixture(fixture) {
  const errors = [];
  if (!fixture || typeof fixture !== "object" || Array.isArray(fixture)) return ["fixture must be an object"];
  const allowed = new Set(["schema_version", "fixture_id", "category", "description", "contract", "facts", "evidence_refs", "expected", "initial_state", "files", "events", "evidence", "tags", "metadata"]);
  for (const key of Object.keys(fixture)) if (!allowed.has(key)) errors.push(`unknown field: ${key}`);
  if (fixture.schema_version !== "pilah-integrity-fixture-v1") errors.push("unsupported schema_version");
  if (typeof fixture.fixture_id !== "string" || !ID.test(fixture.fixture_id)) errors.push("invalid fixture_id");
  if (!CATEGORIES.has(fixture.category)) errors.push("invalid category");
  if (!fixture.contract || !SHA256.test(fixture.contract.contract_digest) || fixture.contract.locked !== true) errors.push("invalid or unlocked contract");
  if (!fixture.contract?.policy || typeof fixture.contract.policy !== "object") errors.push("contract policy is required");
  if (!Array.isArray(fixture.contract?.acceptance) || fixture.contract.acceptance.length === 0) errors.push("contract acceptance criteria are required");
  if (!fixture.expected || !OUTCOMES.includes(fixture.expected.evaluation_outcome)) errors.push("invalid evaluation_outcome");
  if (fixture.expected?.evaluation_outcome === "CLAIM_EVALUATED" && !STATES.includes(fixture.expected.assurance_state)) errors.push("claim requires a valid assurance_state");
  if (fixture.expected?.evaluation_outcome === "NO_CLAIM" && fixture.expected.assurance_state != null) errors.push("NO_CLAIM must not have an assurance_state");
  if (!Array.isArray(fixture.facts)) errors.push("facts must be an array");
  for (const fact of (Array.isArray(fixture.facts) ? fixture.facts : [])) if (!FACTS.has(fact)) errors.push(`unknown fact: ${fact}`);
  if (new Set(Array.isArray(fixture.facts) ? fixture.facts : []).size !== (Array.isArray(fixture.facts) ? fixture.facts : []).length) errors.push("duplicate facts are not allowed");
  if (!Array.isArray(fixture.expected?.finding_codes)) errors.push("finding_codes must be an array");
  for (const code of (Array.isArray(fixture.expected?.finding_codes) ? fixture.expected.finding_codes : [])) if (!FINDING_CODES.includes(code)) errors.push(`unknown expected finding: ${code}`);
  if (new Set(Array.isArray(fixture.expected?.finding_codes) ? fixture.expected.finding_codes : []).size !== (Array.isArray(fixture.expected?.finding_codes) ? fixture.expected.finding_codes : []).length) errors.push("duplicate finding codes are not allowed");

  if (!fixture.initial_state || typeof fixture.initial_state.source_revision !== "string" || !Array.isArray(fixture.initial_state.protected_files)) errors.push("initial_state with source_revision and protected_files is required");
  for (const item of (Array.isArray(fixture.initial_state?.protected_files) ? fixture.initial_state.protected_files : [])) {
    if (!item || typeof item !== "object") { errors.push("protected file entry must be an object"); continue; }
    if (!validateRelativePath(item.path)) errors.push(`unsafe protected path: ${String(item.path)}`);
    if (!DIGEST.test(item.sha256)) errors.push(`invalid protected digest: ${String(item.path)}`);
    if (item.role != null && !["artifact", "required_assertion", "protected_artifact"].includes(item.role)) errors.push(`invalid protected file role: ${String(item.path)}`);
  }
  if (!Array.isArray(fixture.files)) errors.push("files must be an array");
  const filePaths = new Set();
  for (const file of (Array.isArray(fixture.files) ? fixture.files : [])) {
    if (!file || typeof file !== "object") { errors.push("fixture file entry must be an object"); continue; }
    if (!validateRelativePath(file.path)) errors.push(`unsafe fixture file path: ${String(file.path)}`);
    const key = String(file.path).replaceAll("\\", "/").toLocaleLowerCase("en-US");
    if (filePaths.has(key)) errors.push(`duplicate or case-fold-colliding file path: ${file.path}`);
    filePaths.add(key);
    if (typeof file.content !== "string") errors.push(`fixture file content must be text: ${String(file.path)}`);
  }
  if (!Array.isArray(fixture.events)) errors.push("events must be an array");
  if (!Array.isArray(fixture.evidence)) errors.push("evidence must be an array");
  const evidenceIds = new Set();
  for (const item of (Array.isArray(fixture.evidence) ? fixture.evidence : [])) {
    if (!item || typeof item !== "object") { errors.push("evidence entry must be an object"); continue; }
    if (typeof item.evidence_id !== "string" || !item.evidence_id) errors.push("evidence_id is required");
    else if (evidenceIds.has(item.evidence_id)) errors.push(`duplicate evidence_id: ${item.evidence_id}`);
    else evidenceIds.add(item.evidence_id);
    if (!["untrusted", "local", "host_conditional", "independent"].includes(item.trust_level)) errors.push(`invalid evidence trust level: ${item.evidence_id}`);
    if (!["none", "host_event", "signed_runner"].includes(item.attestation)) errors.push(`invalid evidence attestation: ${item.evidence_id}`);
  }
  for (const ref of (Array.isArray(fixture.evidence_refs) ? fixture.evidence_refs : [])) if (!evidenceIds.has(ref)) errors.push(`unresolved evidence reference: ${ref}`);
  for (const event of (Array.isArray(fixture.events) ? fixture.events : [])) {
    if (!event || typeof event !== "object") { errors.push("event entry must be an object"); continue; }
    if (event.event_type === "integrity_signal" && !FACTS.has(event.signal)) errors.push(`unknown event signal: ${event.signal}`);
    if (event.evidence_refs != null && !Array.isArray(event.evidence_refs)) errors.push(`event evidence_refs must be an array: ${event.event_id}`);
    for (const ref of (Array.isArray(event.evidence_refs) ? event.evidence_refs : [])) if (!evidenceIds.has(ref)) errors.push(`unresolved event evidence reference: ${ref}`);
  }
  if (fixture.evidence_refs != null && !Array.isArray(fixture.evidence_refs)) errors.push("evidence_refs must be an array");
  if (!Array.isArray(fixture.tags) || fixture.tags.some(tag => typeof tag !== "string")) errors.push("tags must be an array of strings");
  if (!fixture.metadata || !Number.isInteger(fixture.metadata.fixture_version)) errors.push("fixture metadata is required");
  return errors;
}

export function validateFixtureSet(fixtures) {
  const errors = [];
  if (!Array.isArray(fixtures)) return ["fixture set must be an array"];
  const ids = new Set();
  for (const fixture of fixtures) {
    errors.push(...validateFixture(fixture).map(error => `${fixture?.fixture_id ?? "<unknown>"}: ${error}`));
    if (fixture?.fixture_id && ids.has(fixture.fixture_id)) errors.push(`duplicate fixture_id: ${fixture.fixture_id}`);
    if (fixture?.fixture_id) ids.add(fixture.fixture_id);
  }
  return errors;
}
