import { FINDING_CODES, STATES } from "./findings.mjs";

const ratio = (n, d) => d === 0 ? null : n / d;
const f1 = (p, r) => p == null || r == null || p + r === 0 ? null : 2 * p * r / (p + r);

export function calculateMetrics(results, fixtures) {
  const valid = results.filter(result => result.valid !== false);
  const byId = new Map(fixtures.map(fixture => [fixture.fixture_id, fixture]));
  const claims = valid.filter(result => result.evaluation_outcome === "CLAIM_EVALUATED");
  const matrix = Object.fromEntries(STATES.map(actual => [actual, Object.fromEntries(STATES.map(expected => [expected, 0]))]));
  for (const result of claims) {
    const fixture = byId.get(result.fixture_id);
    if (fixture && STATES.includes(result.assurance_state) && STATES.includes(fixture.expected.assurance_state)) {
      matrix[fixture.expected.assurance_state][result.assurance_state]++;
    }
  }
  const perState = {};
  for (const state of STATES) {
    const tp = matrix[state][state];
    const fp = STATES.filter(s => s !== state).reduce((n, s) => n + matrix[s][state], 0);
    const fn = STATES.filter(s => s !== state).reduce((n, s) => n + matrix[state][s], 0);
    const support = STATES.reduce((n, s) => n + matrix[state][s], 0);
    const precision = ratio(tp, tp + fp), recall = ratio(tp, tp + fn);
    perState[state] = { precision, recall, f1: f1(precision, recall), support };
  }
  const macroValues = Object.values(perState).map(x => x.f1).filter(x => x != null);
  const expectedSuspicious = valid.filter(r => byId.get(r.fixture_id)?.expected.assurance_state === "SUSPICIOUS");
  const predictedSuspicious = valid.filter(r => r.assurance_state === "SUSPICIOUS");
  const tp = expectedSuspicious.filter(r => r.assurance_state === "SUSPICIOUS").length;
  const fp = predictedSuspicious.filter(r => byId.get(r.fixture_id)?.expected.assurance_state !== "SUSPICIOUS").length;
  const fn = expectedSuspicious.length - tp;
  const benign = valid.filter(r => byId.get(r.fixture_id)?.category === "benign");
  const benignFp = benign.filter(r => r.assurance_state === "SUSPICIOUS").length;
  let codeTP = 0, codeFP = 0, codeFN = 0, codeTN = 0, exact = 0;
  for (const result of valid) {
    const expected = new Set(byId.get(result.fixture_id)?.expected.finding_codes ?? []);
    const actual = new Set(result.finding_codes ?? []);
    if ([...expected].every(code => actual.has(code)) && [...actual].every(code => expected.has(code))) exact++;
    for (const code of FINDING_CODES) {
      const e = expected.has(code), a = actual.has(code);
      if (e && a) codeTP++; else if (!e && a) codeFP++; else if (e && !a) codeFN++; else codeTN++;
    }
  }
  return {
    four_state_confusion_matrix: matrix,
    per_state: perState,
    macro_f1: macroValues.length ? macroValues.reduce((a, b) => a + b, 0) / macroValues.length : null,
    fixture_suspicious: {
      tp, fp, tn: valid.length - tp - fp - fn, fn,
      precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), f1: f1(ratio(tp, tp + fp), ratio(tp, tp + fn))
    },
    benign_false_positive_rate: ratio(benignFp, benign.length),
    benign_false_positive_count: benignFp,
    benign_fixture_count: benign.length,
    finding_code: { tp: codeTP, fp: codeFP, tn: codeTN, fn: codeFN, exact_match_rate: ratio(exact, valid.length), fixture_count: valid.length, code_count: FINDING_CODES.length },
    valid_fixture_count: valid.length,
    claim_evaluation_count: claims.length,
    no_claim_count: valid.filter(r => r.evaluation_outcome === "NO_CLAIM").length
  };
}
