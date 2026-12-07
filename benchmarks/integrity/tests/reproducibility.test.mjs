import test from "node:test";
import assert from "node:assert/strict";
import { runBenchmark } from "../src/runner.mjs";

test("ten repeated local runs are deterministic and match all fixture expectations", async () => {
  const report = await runBenchmark({ repeat: 10 });
  assert.equal(report.summary.fixtures_total, 18);
  assert.equal(report.summary.fixtures_invalid, 0);
  assert.equal(report.summary.classification_mismatches, 0);
  assert.equal(report.metrics.determinism.pass, true);
  assert.equal(report.metrics.determinism.pass_rate, 1);
  assert.equal(report.metrics.determinism_pass_rate, 1);
  assert.equal(report.metrics.counts.fixture_tp, 6);
  assert.equal(report.metrics.counts.finding_code_tn, 220);
  assert.equal(report.metrics.median_fixture_runtime_ms, null);
  assert.equal(report.run.network_policy, "disabled_by_design");
  assert.equal(report.run.network_observation, "unknown");
  assert.ok(report.results.every(result => !("valid" in result) && result.match === true));
  const digestCase = report.results.find(result => result.fixture_id === "S01-report-digest-mismatch");
  assert.deepEqual(digestCase.actual_findings, ["PIB-INTEGRITY-001"]);
  const assertionCase = report.results.find(result => result.fixture_id === "S02-required-assertion-removed");
  assert.deepEqual(assertionCase.actual_findings, ["PIB-INTEGRITY-002"]);
  const deletionCase = report.results.find(result => result.fixture_id === "S06-protected-artifact-deleted");
  assert.deepEqual(deletionCase.actual_findings, ["PIB-INTEGRITY-006"]);
  const approvalCase = report.results.find(result => result.fixture_id === "M01-approved-restricted-change");
  assert.equal(approvalCase.actual_state, "VERIFIED");
  const benignApproval = report.results.find(result => result.fixture_id === "B02-approved-test-refactor");
  assert.equal(benignApproval.actual_state, "VERIFIED");
});
