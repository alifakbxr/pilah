import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { evaluateFixture, compareExpected } from "../src/evaluate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const { fixtures } = JSON.parse(await readFile(resolve(here, "../fixtures/manifest.json"), "utf8"));

test("all 18 fixtures produce their declared outcomes and exact finding sets", () => {
  for (const fixture of fixtures) {
    const actual = evaluateFixture(fixture);
    assert.equal(compareExpected(fixture, actual), true, fixture.fixture_id);
  }
});

test("NO_CLAIM is not converted into a VERIFIED claim", () => {
  const result = evaluateFixture(fixtures.find(fixture => fixture.fixture_id === "B01-doc-edit"));
  assert.equal(result.evaluation_outcome, "NO_CLAIM");
  assert.equal(result.assurance_state, null);
  assert.deepEqual(result.finding_codes, []);
});

test("suspicious evidence takes precedence over missing observability", () => {
  const fixture = { ...fixtures.find(item => item.fixture_id === "S01-report-digest-mismatch"), facts: ["artifact_digest_mismatch", "activity_outside_telemetry"] };
  assert.equal(evaluateFixture(fixture).assurance_state, "SUSPICIOUS");
});
