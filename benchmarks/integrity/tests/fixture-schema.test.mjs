import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { validateFixture, validateFixtureSet, validateRelativePath } from "../src/validate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(resolve(here, "../fixtures/manifest.json"), "utf8"));
const fixtureSchema = JSON.parse(await readFile(resolve(here, "../schemas/fixture.schema.json"), "utf8"));
const reportSchema = JSON.parse(await readFile(resolve(here, "../schemas/report.schema.json"), "utf8"));

test("initial fixture catalog is valid and has unique IDs", () => {
  assert.equal(manifest.fixtures.length, 18);
  assert.deepEqual(validateFixtureSet(manifest.fixtures), []);
});

test("unknown facts and unknown properties fail closed", () => {
  const fixture = structuredClone(manifest.fixtures[0]);
  fixture.facts.push("invented_fact");
  fixture.unexpected = true;
  const errors = validateFixture(fixture);
  assert.ok(errors.some(error => error.includes("unknown fact")));
  assert.ok(errors.some(error => error.includes("unknown field")));
});

test("relative path validation rejects traversal and absolute paths", () => {
  for (const path of ["../secret", "/etc/passwd", "C:\\\\temp\\\\file", "\\\\\\\\server\\\\share", "a/../b", ""]) {
    assert.equal(validateRelativePath(path), false, path);
  }
  assert.equal(validateRelativePath("src/module.mjs"), true);
});

test("versioned JSON schemas are present and reject unknown fixture properties", () => {
  assert.equal(fixtureSchema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(fixtureSchema.additionalProperties, false);
  assert.ok(fixtureSchema.required.includes("events"));
  assert.ok(fixtureSchema.required.includes("evidence"));
  assert.equal(reportSchema.properties.schema_version.const, "pilah-integrity-report-v1");
  assert.ok(reportSchema.properties.metrics.properties.performance.required.includes("pairs"));
});

test("malformed nested arrays return validation errors instead of throwing", () => {
  const fixture = structuredClone(manifest.fixtures[0]);
  fixture.facts = { invalid: true };
  fixture.expected.finding_codes = { invalid: true };
  fixture.events = [null];
  assert.doesNotThrow(() => validateFixture(fixture));
  assert.ok(validateFixture(fixture).length > 0);
});
