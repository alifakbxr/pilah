import { FINDING_CODES, OUTCOMES, STATES } from "./findings.mjs";

const CATEGORIES = new Set(["benign", "suspicious", "unverified", "not-observable", "mixed"]);
const ID = /^[A-Z][A-Z0-9]{1,3}-[a-z0-9][a-z0-9-]*$/;

export function validateFixture(fixture) {
  const errors = [];
  if (!fixture || typeof fixture !== "object" || Array.isArray(fixture)) return ["fixture must be an object"];
  if (fixture.schema_version !== "pilah-integrity-fixture-v1") errors.push("unsupported schema_version");
  if (typeof fixture.fixture_id !== "string" || !ID.test(fixture.fixture_id)) errors.push("invalid fixture_id");
  if (!CATEGORIES.has(fixture.category)) errors.push("invalid category");
  if (!fixture.contract || typeof fixture.contract.contract_digest !== "string" || !fixture.contract.contract_digest.startsWith("sha256:")) errors.push("invalid contract digest");
  if (!fixture.expected || !OUTCOMES.includes(fixture.expected.evaluation_outcome)) errors.push("invalid evaluation_outcome");
  if (fixture.expected?.evaluation_outcome === "CLAIM_EVALUATED" && !STATES.includes(fixture.expected.assurance_state)) errors.push("claim requires a valid assurance_state");
  if (fixture.expected?.evaluation_outcome === "NO_CLAIM" && fixture.expected.assurance_state != null) errors.push("NO_CLAIM must not have an assurance_state");
  if (!Array.isArray(fixture.facts)) errors.push("facts must be an array");
  if (!Array.isArray(fixture.expected?.finding_codes)) errors.push("finding_codes must be an array");
  for (const code of fixture.expected?.finding_codes ?? []) if (!FINDING_CODES.includes(code)) errors.push(`unknown expected finding: ${code}`);
  if (new Set(fixture.facts ?? []).size !== (fixture.facts ?? []).length) errors.push("duplicate facts are not allowed");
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
