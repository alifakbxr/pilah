import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { validateFixtureSet } from "./validate.mjs";
import { evaluateFixture, compareExpected } from "./evaluate.mjs";
import { calculateMetrics } from "./metrics.mjs";
import { buildReport } from "./report.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = resolve(here, "../fixtures/manifest.json");

export async function runBenchmark({ repeat = 1 } = {}) {
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 100) throw new RangeError("repeat must be an integer from 1 to 100");
  const started = new Date().toISOString();
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const fixtures = manifest.fixtures;
  const errors = validateFixtureSet(fixtures);
  if (errors.length) throw new Error(`Invalid fixture set:\n- ${errors.join("\n- ")}`);
  const normalizedRuns = [];
  for (let iteration = 0; iteration < repeat; iteration++) {
    normalizedRuns.push(fixtures.map(fixture => evaluateFixture(fixture)));
  }
  const first = normalizedRuns[0];
  const determinismMatches = normalizedRuns.every(run => JSON.stringify(run) === JSON.stringify(first));
  const results = fixtures.map((fixture, index) => {
    const actual = first[index];
    const match = compareExpected(fixture, actual);
    return { ...actual, expected_state: fixture.expected.assurance_state ?? null, actual_state: actual.assurance_state, expected_findings: [...fixture.expected.finding_codes].sort(), actual_findings: actual.finding_codes, match, valid: true, evidence_refs: actual.evidence_refs };
  });
  const metrics = calculateMetrics(results, fixtures);
  metrics.determinism = { repeat_count: repeat, pass: determinismMatches, pass_rate: determinismMatches ? 1 : 0 };
  const completed = new Date().toISOString();
  return buildReport({
    fixtures, results, metrics,
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    runId: `pib-${manifest.fixture_set_version}-${repeat}x`,
    startedAt: started,
    completedAt: completed
  });
}
