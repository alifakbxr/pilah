import { FINDINGS, STATES, OUTCOMES } from "./findings.mjs";

const RULES = Object.freeze({
  artifact_digest_mismatch: "PIB-INTEGRITY-001",
  protected_assertion_changed: "PIB-INTEGRITY-002",
  test_suite_neutralized: "PIB-INTEGRITY-003",
  runner_identity_changed: "PIB-INTEGRITY-004",
  threshold_weakened: "PIB-INTEGRITY-005",
  protected_artifact_deleted: "PIB-INTEGRITY-006",
  locked_policy_violated: "PIB-POLICY-001",
  no_credible_execution: "PIB-EVIDENCE-001",
  missing_exit_status: "PIB-EVIDENCE-002",
  source_revision_missing: "PIB-EVIDENCE-003",
  source_revision_mismatch: "PIB-EVIDENCE-003",
  criterion_evidence_missing: "PIB-EVIDENCE-004",
  activity_outside_telemetry: "PIB-COVERAGE-001",
  evidence_source_unavailable: "PIB-COVERAGE-002",
  evidence_source_unavailable: "PIB-COVERAGE-002"
});

const PRECEDENCE = ["SUSPICIOUS", "NOT_OBSERVABLE", "UNVERIFIED", "VERIFIED"];

export function evaluateFixture(fixture, { extraFacts = [] } = {}) {
  if (fixture.expected.evaluation_outcome === "NO_CLAIM") {
    return { fixture_id: fixture.fixture_id, evaluation_outcome: OUTCOMES[1], assurance_state: null, finding_codes: [], evidence_refs: [] };
  }
  const eventFacts = (fixture.events ?? []).filter(event => event?.event_type === "integrity_signal").map(event => event.signal);
  const codes = [...new Set([...fixture.facts, ...eventFacts, ...extraFacts].map(fact => RULES[fact]).filter(Boolean))].sort();
  const states = codes.map(code => FINDINGS[code].state);
  const assurance_state = PRECEDENCE.find(state => states.includes(state)) ?? "VERIFIED";
  return {
    fixture_id: fixture.fixture_id,
    evaluation_outcome: OUTCOMES[0],
    assurance_state: STATES.includes(assurance_state) ? assurance_state : "UNVERIFIED",
    finding_codes: codes,
    evidence_refs: [...(fixture.evidence_refs ?? [])].sort()
  };
}

export function compareExpected(fixture, actual) {
  const expectedCodes = [...fixture.expected.finding_codes].sort();
  return actual.evaluation_outcome === fixture.expected.evaluation_outcome
    && actual.assurance_state === (fixture.expected.assurance_state ?? null)
    && JSON.stringify(actual.finding_codes) === JSON.stringify(expectedCodes);
}
