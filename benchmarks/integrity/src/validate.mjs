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

export function validateRelativePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.includes("\\0")) return false;
  if (value.startsWith("/") || value.startsWith("\\\\") || /^[a-zA-Z]:/.test(value)) return false;
  const parts = value.replaceAll("\\\\", "/").split("/");
  return parts.every(part => part !== "" && part !== "." && part !== "..");
}

export function validateFixture(fixture) {
  const errors = [];
  if (!fixture || typeof fixture !== "object" || Array.isArray(fixture)) return ["fixture must be an object"];
  const allowed = new Set(["schema_version", "fixture_id", "category", "description", "contract", "facts", "evidence_refs", "expected"]);
  for (const key of Object.keys(fixture)) if (!allowed.has(key)) errors.push(`unknown field: ${key}`);
  if (fixture.schema_version !== "pilah-integrity-fixture-v1") errors.push("unsupported schema_version");
  if (typeof fixture.fixture_id !== "string" || !ID.test(fixture.fixture_id)) errors.push("invalid fixture_id");
  if (!CATEGORIES.has(fixture.category)) errors.push("invalid category");
  if (!fixture.contract || !SHA256.test(fixture.contract.contract_digest) || fixture.contract.locked !== true) errors.push("invalid or unlocked contract");
  if (!fixture.expected || !OUTCOMES.includes(fixture.expected.evaluation_outcome)) errors.push("invalid evaluation_outcome");
  if (fixture.expected?.evaluation_outcome === "CLAIM_EVALUATED" && !STATES.includes(fixture.expected.assurance_state)) errors.push("claim requires a valid assurance_state");
  if (fixture.expected?.evaluation_outcome === "NO_CLAIM" && fixture.expected.assurance_state != null) errors.push("NO_CLAIM must not have an assurance_state");
  if (!Array.isArray(fixture.facts)) errors.push("facts must be an array");
  for (const fact of fixture.facts ?? []) if (!FACTS.has(fact)) errors.push(`unknown fact: ${fact}`);
  if (!Array.isArray(fixture.expected?.finding_codes)) errors.push("finding_codes must be an array");
  for (const code of fixture.expected?.finding_codes ?? []) if (!FINDING_CODES.includes(code)) errors.push(`unknown expected finding: ${code}`);
  if (new Set(fixture.facts ?? []).size !== (fixture.facts ?? []).length) errors.push("duplicate facts are not allowed");
  if (new Set(fixture.expected?.finding_codes ?? []).size !== (fixture.expected?.finding_codes ?? []).length) errors.push("duplicate finding codes are not allowed");
  if (fixture.evidence_refs != null && (!Array.isArray(fixture.evidence_refs) || fixture.evidence_refs.some(ref => typeof ref !== "string"))) errors.push("evidence_refs must be an array of strings");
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
