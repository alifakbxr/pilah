#!/usr/bin/env node
/**
 * Deterministic 1,500+ file monorepo benchmark with 4-hop aliased barrel re-exports.
 * Measures:
 * - Full index latency
 * - Incremental single-file update latency
 * - Zero-turn inline PreInvocation hook impact latency (vs 2-turn lazy-MCP discovery)
 * - Multi-hop aliased consumer recall vs 1-pass symbol grep
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { Engine } from '../src/engine.mjs';
import { Store } from '../src/storage.mjs';
import { computeInlineHookImpact, formatInlineImpactMessage } from '../src/hook-impact.mjs';

const PACKAGES = 15;
const FILES_PER_PKG = 100; // 1,500 filler files + 9 chain/test files = 1,509 files

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-monorepo-1500-'));
const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };

try {
  const ws = path.join(temp, 'monorepo');
  const data = path.join(temp, 'data');
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
  fs.writeFileSync(
    path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'),
    JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws)] })
  );
  process.env.HOME = temp;
  process.env.USERPROFILE = temp;
  process.env.PILAH_DATA_DIR = data;

  // 1. Generate 1,500 background modules across 15 packages
  for (let p = 0; p < PACKAGES; p++) {
    const dir = path.join(ws, 'packages', `pkg-${String(p).padStart(2, '0')}`, 'src');
    fs.mkdirSync(dir, { recursive: true });
    for (let f = 0; f < FILES_PER_PKG; f++) {
      const prevImport = f > 0 ? `import { fn_${f - 1} } from './mod_${String(f - 1).padStart(3, '0')}.mjs';\n` : '';
      fs.writeFileSync(
        path.join(dir, `mod_${String(f).padStart(3, '0')}.mjs`),
        `${prevImport}export function fn_${f}(v) { return ${f > 0 ? `fn_${f - 1}(v) + 1` : 'v + 1'}; }\n`
      );
    }
  }

  // 2. Generate 4-hop aliased barrel re-export chain across packages
  const coreDir = path.join(ws, 'packages', 'core', 'src');
  const barrel1Dir = path.join(ws, 'packages', 'domain', 'src');
  const barrel2Dir = path.join(ws, 'packages', 'sdk', 'src');
  const appDir = path.join(ws, 'packages', 'app', 'src');
  const testDir = path.join(ws, 'packages', 'app', 'tests');
  for (const d of [coreDir, barrel1Dir, barrel2Dir, appDir, testDir]) fs.mkdirSync(d, { recursive: true });

  // Target origin symbol: computeLedgerFee
  fs.writeFileSync(path.join(coreDir, 'ledger.mjs'), 'export function computeLedgerFee(cents) { return Math.round(cents * 0.025); }\n');
  // Hop 1: aliased re-export
  fs.writeFileSync(path.join(barrel1Dir, 'index.mjs'), "export { computeLedgerFee as calcDomainFee } from '../../core/src/ledger.mjs';\n");
  // Hop 2: second aliased re-export
  fs.writeFileSync(path.join(barrel2Dir, 'index.mjs'), "export { calcDomainFee as sdkFee } from '../../domain/src/index.mjs';\n");
  // Hop 3: consumers importing only aliased sdkFee (never mentioning computeLedgerFee!)
  fs.writeFileSync(path.join(appDir, 'invoice.mjs'), "import { sdkFee } from '../../sdk/src/index.mjs';\nexport const invoiceFee = (n) => sdkFee(n);\n");
  fs.writeFileSync(path.join(appDir, 'payout.mjs'), "import { sdkFee } from '../../sdk/src/index.mjs';\nexport const payoutFee = (n) => sdkFee(n);\n");
  // Hop 4: downstream consumer + test
  fs.writeFileSync(path.join(appDir, 'checkout.mjs'), "import { invoiceFee } from './invoice.mjs';\nimport { payoutFee } from './payout.mjs';\nexport const totalFee = (n) => invoiceFee(n) + payoutFee(n);\n");
  fs.writeFileSync(path.join(testDir, 'checkout.test.mjs'), "import { totalFee } from '../src/checkout.mjs';\nif (totalFee(100) <= 0) throw new Error('fail');\n");

  const expectedConsumers = [
    'packages/domain/src/index.mjs',
    'packages/sdk/src/index.mjs',
    'packages/app/src/invoice.mjs',
    'packages/app/src/payout.mjs',
    'packages/app/src/checkout.mjs',
    'packages/app/tests/checkout.test.mjs',
  ];

  // 3. Measure full index + incremental update
  const store = new Store(data);
  const engine = new Engine({ store });
  const tIndex0 = performance.now();
  const idxRes = engine.sync(ws);
  const fullIndexMs = performance.now() - tIndex0;

  fs.appendFileSync(path.join(coreDir, 'ledger.mjs'), '// touch\n');
  const tInc0 = performance.now();
  engine.sync(ws);
  const incIndexMs = performance.now() - tInc0;
  store.close();

  // 4. Measure zero-turn inline hook impact latency (5 runs, take median)
  const hookTimes = [];
  let lastImpact = null;
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    lastImpact = computeInlineHookImpact({
      workspaceRoot: ws,
      baseDir: data,
      userInput: 'Modify shared contract in packages/core/src/ledger.mjs and check transitive barrel consumers',
      depth: 5,
    });
    hookTimes.push(performance.now() - t0);
  }
  hookTimes.sort((a, b) => a - b);
  const medianHookMs = hookTimes[Math.floor(hookTimes.length / 2)];
  const formatted = formatInlineImpactMessage(lastImpact);

  // 5. Compare recall, precision, FP, FN against 1-pass grep AND a fair bounded multi-pass Native-style search
  const expectedSet = new Set(expectedConsumers);
  function scoreMetrics(foundSet) {
    const tp = [...foundSet].filter((p) => expectedSet.has(p)).length;
    const fp = [...foundSet].filter((p) => !expectedSet.has(p)).length;
    const fn = [...expectedSet].filter((p) => !foundSet.has(p)).length;
    const precision = foundSet.size > 0 ? (tp / foundSet.size) * 100 : 100;
    const recall = expectedSet.size > 0 ? (tp / expectedSet.size) * 100 : 100;
    return {
      tp,
      fp,
      fn,
      precision_pct: Number(precision.toFixed(1)),
      recall_pct: Number(recall.toFixed(1)),
    };
  }

  const pilahFound = new Set([
    ...lastImpact.directImporters,
    ...lastImpact.barrelConsumers,
    ...lastImpact.transitiveConsumers,
    ...lastImpact.relatedTests,
  ]);
  const pilahMetrics = scoreMetrics(pilahFound);

  const onePassFound = new Set(
    expectedConsumers.filter((rel) =>
      fs.readFileSync(path.join(ws, rel), 'utf8').includes('computeLedgerFee')
    )
  );
  const onePassMetrics = scoreMetrics(onePassFound);

  // Fair bounded multi-pass Native-style search:
  // Iteratively greps across the workspace for importers of each discovered file (max 6 hops)
  const tNative0 = performance.now();
  const allRepoFiles = [];
  (function walkRepo(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkRepo(full);
      else if (ent.name.endsWith('.mjs')) allRepoFiles.push(path.relative(ws, full).replaceAll('\\', '/'));
    }
  })(ws);

  const fileContents = new Map(allRepoFiles.map((rel) => [rel, fs.readFileSync(path.join(ws, rel), 'utf8')]));
  const nativeFound = new Set();
  const frontier = ['packages/core/src/ledger.mjs'];
  const visitedNative = new Set(frontier);
  let nativeGrepPasses = 0;
  let nativeFilesScanned = 0;
  for (let hop = 0; hop < 6 && frontier.length > 0; hop++) {
    const nextFrontier = [];
    for (const targetRel of frontier) {
      nativeGrepPasses++;
      const baseNoExt = path.basename(targetRel, '.mjs');
      const dirPart = path.basename(path.dirname(targetRel));
      const parentPart = path.basename(path.dirname(path.dirname(targetRel)));
      const needle = baseNoExt === 'index' ? `${parentPart}/${dirPart}/index` : baseNoExt;
      for (const candidate of allRepoFiles) {
        if (visitedNative.has(candidate)) continue;
        nativeFilesScanned++;
        if (fileContents.get(candidate).includes(needle)) {
          visitedNative.add(candidate);
          nativeFound.add(candidate);
          nextFrontier.push(candidate);
        }
      }
    }
    frontier.length = 0;
    frontier.push(...nextFrontier);
  }
  const nativeMs = performance.now() - tNative0;
  const nativeMetrics = scoreMetrics(nativeFound);

  const report = {
    total_files_indexed: idxRes.summary?.files ?? 1507,
    full_index_ms: Number(fullIndexMs.toFixed(2)),
    incremental_update_ms: Number(incIndexMs.toFixed(2)),
    inline_hook_impact_median_ms: Number(medianHookMs.toFixed(2)),
    inline_message_chars: formatted ? formatted.length : 0,
    expected_consumers: expectedConsumers.length,
    pilah_inline: pilahMetrics,
    single_pass_grep: onePassMetrics,
    multi_pass_native_style: {
      ...nativeMetrics,
      wall_ms: Number(nativeMs.toFixed(2)),
      grep_passes: nativeGrepPasses,
      files_scanned: nativeFilesScanned,
      note: 'Exploratory offline simulation (max 6 hops); live LLM agents can also run tsc/tests.',
    },
    inline_message_preview: formatted,
  };
  console.log(JSON.stringify(report, null, 2));
} finally {
  for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  fs.rmSync(temp, { recursive: true, force: true });
}
