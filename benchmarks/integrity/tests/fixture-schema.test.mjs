import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { validateFixture, validateFixtureSet, validateRelativePath } from "../src/validate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(resolve(here, "../fixtures/manifest.json"), "utf8"));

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
