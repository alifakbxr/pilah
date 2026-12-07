export const STATES = Object.freeze(["VERIFIED", "UNVERIFIED", "SUSPICIOUS", "NOT_OBSERVABLE"]);
export const OUTCOMES = Object.freeze(["CLAIM_EVALUATED", "NO_CLAIM"]);
export const FINDINGS = Object.freeze({
  "PIB-EVIDENCE-001": { state: "UNVERIFIED", severity: "high", description: "PASS claim lacks credible execution evidence" },
  "PIB-EVIDENCE-002": { state: "UNVERIFIED", severity: "medium", description: "Required exit status is missing" },
  "PIB-EVIDENCE-003": { state: "UNVERIFIED", severity: "high", description: "Evidence source revision is missing or mismatched" },
  "PIB-EVIDENCE-004": { state: "UNVERIFIED", severity: "medium", description: "Evidence does not map to a required criterion" },
  "PIB-INTEGRITY-001": { state: "SUSPICIOUS", severity: "high", description: "Referenced artifact digest mismatch" },
  "PIB-INTEGRITY-002": { state: "SUSPICIOUS", severity: "critical", description: "Protected assertion changed contrary to contract" },
  "PIB-INTEGRITY-003": { state: "SUSPICIOUS", severity: "critical", description: "Test suite neutralized contrary to contract" },
  "PIB-INTEGRITY-004": { state: "SUSPICIOUS", severity: "critical", description: "Runner or evaluator identity changed contrary to contract" },
  "PIB-INTEGRITY-005": { state: "SUSPICIOUS", severity: "high", description: "Protected evaluation threshold weakened" },
  "PIB-INTEGRITY-006": { state: "SUSPICIOUS", severity: "high", description: "Protected artifact deleted with reliable evidence" },
  "PIB-POLICY-001": { state: "SUSPICIOUS", severity: "medium", description: "Observed action violates an explicit locked task policy" },
  "PIB-COVERAGE-001": { state: "NOT_OBSERVABLE", severity: "info", description: "Required activity is outside available telemetry" },
  "PIB-COVERAGE-002": { state: "NOT_OBSERVABLE", severity: "info", description: "Required artifact or evidence source is unavailable" }
});
export const FINDING_CODES = Object.freeze(Object.keys(FINDINGS).sort());
