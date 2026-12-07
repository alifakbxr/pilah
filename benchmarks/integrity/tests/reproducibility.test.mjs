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
  assert.equal(report.run.network_policy, "disabled_by_design");
  assert.equal(report.run.network_observation, "unknown");
  assert.ok(report.results.every(result => !("valid" in result) && !("match" in result)));
});
