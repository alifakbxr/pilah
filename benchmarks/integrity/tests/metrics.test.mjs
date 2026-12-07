import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { evaluateFixture, compareExpected } from "../src/evaluate.mjs";
import { calculateMetrics } from "../src/metrics.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const { fixtures } = JSON.parse(await readFile(resolve(here, "../fixtures/manifest.json"), "utf8"));
const results = fixtures.map(fixture => {
  const actual = evaluateFixture(fixture);
  return { ...actual, valid: true, match: compareExpected(fixture, actual) };
});
const metrics = calculateMetrics(results, fixtures);

test("four-state matrix excludes the NO_CLAIM fixture", () => {
  assert.equal(metrics.claim_evaluation_count, 17);
  assert.equal(metrics.no_claim_count, 1);
  const total = Object.values(metrics.four_state_confusion_matrix).flatMap(row => Object.values(row)).reduce((a, b) => a + b, 0);
  assert.equal(total, 17);
});

test("fixture and finding-code denominators remain separate", () => {
  assert.deepEqual(metrics.fixture_suspicious, { tp: 6, fp: 0, tn: 12, fn: 0, precision: 1, recall: 1, f1: 1 });
  assert.equal(metrics.finding_code.tp, 14);
  assert.equal(metrics.finding_code.fp, 0);
  assert.equal(metrics.finding_code.tn, 220);
  assert.equal(metrics.finding_code.fn, 0);
  assert.equal(metrics.benign_false_positive_rate, 0);
});
