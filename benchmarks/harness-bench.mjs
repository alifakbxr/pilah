#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { Engine } from '../src/engine.mjs';
import { authorizeWorkspace } from '../src/security.mjs';
import { filterToolOutput } from '../src/output-filter.mjs';
import { selectAdaptiveStrategy } from '../src/adaptive-strategy.mjs';

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-harness-bench-'));
const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PLUGIN_DATA: process.env.PLUGIN_DATA };

try {
  process.env.HOME = base;
  process.env.USERPROFILE = base;
  process.env.PILAH_DATA_DIR = path.join(base, 'data');
  delete process.env.PLUGIN_DATA;

  const work = path.join(base, 'fixture');
  fs.mkdirSync(path.join(work, 'src'), { recursive: true });
  fs.writeFileSync(path.join(work, 'package.json'), '{"name":"bench-fixture","scripts":{"test":"node --test"}}');
  const fileCount = 300;
  const padding = '// deterministic module padding line for realistic lexer workload\n'.repeat(45);
  for (let i = 0; i < fileCount; i++) {
    const imp = i > 0 ? `import { m${i - 1} } from './m${i - 1}.js';\n` : '';
    fs.writeFileSync(path.join(work, 'src', `m${i}.js`), `${imp}${padding}export function m${i}() { return ${i}; }\n`);
  }
  const past = new Date(Date.now() - 5000);
  for (let i = 0; i < fileCount; i++) fs.utimesSync(path.join(work, 'src', `m${i}.js`), past, past);

  authorizeWorkspace(work);
  const engine = new Engine();
  try {
    const tCold0 = performance.now();
    const cold = engine.sync(work);
    const coldMs = performance.now() - tCold0;

    const warmSamples = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      engine.sync(work);
      warmSamples.push(performance.now() - t0);
    }

    const incSamples = [];
    const fullSamples = [];
    let lastIncStats = null;
    for (let i = 0; i < 5; i++) {
      fs.writeFileSync(path.join(work, 'src', 'm150.js'), `import { m149 } from './m149.js';\n${padding}export function m150() { return ${1500 + i}; }\n`);
      const t0 = performance.now();
      const inc = engine.sync(work);
      incSamples.push(performance.now() - t0);
      lastIncStats = inc.scan_stats;

      // Apples-to-apples forced full rebuild: edit a different file with verifyIntegrity:true
      // (and force full path via touching a manifest or using a separate fresh edit)
      fs.writeFileSync(path.join(work, 'src', 'm151.js'), `import { m150 } from './m150.js';\n${padding}export function m151() { return ${2500 + i}; }\n`);
      const origPersistIndex = engine.store.persistIndex;
      engine.store.persistIndex = function (...args) { return origPersistIndex.apply(this, args); };
      const tFull0 = performance.now();
      engine.sync(work, { verifyIntegrity: true });
      fullSamples.push(performance.now() - tFull0);
      delete engine.store.persistIndex;
    }

    // Output filter benchmark
    const testLog = Array.from({ length: 200 }, (_, i) => `✔ suite check #${i + 1} passed (0.4ms)`).join('\n')
      + '\n✖ auth guard rejects expired token\n  AssertionError: expected 401\n    at checkAuth (src/auth.js:88:5)\nℹ tests 201\nℹ pass 200\nℹ fail 1\n';
    const tf0 = performance.now();
    const filteredTest = filterToolOutput(testLog);
    const filterMs = performance.now() - tf0;

    const strategy = selectAdaptiveStrategy({ task: 'Refactor auth middleware across routes', repoFiles: fileCount, affectedFiles: 8 });

    console.log(JSON.stringify({
      benchmark: 'pilah-harness-local-deterministic',
      system: process.platform,
      node: process.versions.node,
      fixture_files: cold.index.files.length,
      indexing_ms: {
        cold_full_ms: +coldMs.toFixed(2),
        warm_no_change_median_ms: +median(warmSamples).toFixed(2),
        incremental_single_edit_median_ms: +median(incSamples).toFixed(2),
        forced_full_rebuild_median_ms: +median(fullSamples).toFixed(2),
        incremental_parsed_files: lastIncStats?.parsed_files ?? null,
        incremental_reused_files: lastIncStats?.reused_files ?? null
      },
      output_filter: {
        kind: filteredTest.kind,
        latency_ms: +filterMs.toFixed(2),
        raw_chars: filteredTest.stats.raw_chars,
        filtered_chars: filteredTest.stats.filtered_chars,
        saved_pct: filteredTest.stats.saved_pct,
        error_preserved: filteredTest.output.includes('AssertionError: expected 401')
      },
      adaptive_strategy_sample: {
        tier: strategy.tier,
        recommended_budget_tokens: strategy.recommended_budget_tokens,
        role_topology: strategy.role_topology
      },
      disclaimer: 'Measured local deterministic Node.js execution only; not an LLM provider token or model-quality benchmark.'
    }, null, 2));
  } finally {
    engine.close();
  }
} finally {
  for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  fs.rmSync(base, { recursive: true, force: true });
}
