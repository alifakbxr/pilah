import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { runBenchmark } from "./src/runner.mjs";

const args = process.argv.slice(2);
const repeatIndex = args.indexOf("--repeat");
const repeat = repeatIndex >= 0 ? Number(args[repeatIndex + 1]) : 10;
const performanceEnabled = args.includes("--performance");
const outputIndex = args.indexOf("--output");
const output = outputIndex >= 0 ? resolve(args[outputIndex + 1]) : null;

try {
  const report = await runBenchmark({ repeat, performance: performanceEnabled ? {} : null });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  if (output) await writeFile(output, json, { flag: "wx" });
  else process.stdout.write(json);
  if (report.summary.classification_mismatches > 0 || !report.metrics.determinism.pass) process.exitCode = 1;
} catch (error) {
  process.stderr.write(`PIB failed: ${error.message}\n`);
  process.exitCode = 1;
}
