#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { Engine } from '../src/engine.mjs';
import { authorizeWorkspace } from '../src/security.mjs';
import { filterToolOutput } from '../src/output-filter.mjs';
import { assessTaskIntegrity } from '../src/integrity-verifier.mjs';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-edit-verify-'));
const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PLUGIN_DATA: process.env.PLUGIN_DATA };

try {
  process.env.HOME = base;
  process.env.USERPROFILE = base;
  process.env.PILAH_DATA_DIR = path.join(base, 'data');
  delete process.env.PLUGIN_DATA;

  // Build a 300-file monorepo fixture with barrel re-exports (src/core/index.js)
  const work = path.join(base, 'monorepo');
  fs.mkdirSync(path.join(work, 'src', 'core'), { recursive: true });
  fs.mkdirSync(path.join(work, 'src', 'features'), { recursive: true });
  fs.writeFileSync(path.join(work, 'package.json'), '{"name":"monorepo-fixture","scripts":{"test":"node --test"}}');

  const pad = '// deterministic source body line\n'.repeat(35);
  fs.writeFileSync(path.join(work, 'src', 'core', 'pricing.js'), `${pad}export function calcTotal(amount) { return amount * 1.1; }\n`);
  fs.writeFileSync(path.join(work, 'src', 'core', 'index.js'), "export { calcTotal } from './pricing.js';\n");
  fs.writeFileSync(path.join(work, 'src', 'features', 'checkout.js'), "import { calcTotal } from '../core/index.js';\nexport function checkout(x) { return calcTotal(x); }\n");
  fs.writeFileSync(path.join(work, 'src', 'features', 'invoice.js'), "import { calcTotal } from '../core/index.js';\nexport function invoice(x) { return calcTotal(x); }\n");

  for (let i = 0; i < 296; i++) {
    const dep = i > 0 ? `import { mod${i - 1} } from './mod${i - 1}.js';\n` : '';
    fs.writeFileSync(path.join(work, 'src', 'features', `mod${i}.js`), `${dep}${pad}export function mod${i}() { return ${i}; }\n`);
  }
  const past = new Date(Date.now() - 5000);
  for (const dir of [path.join(work, 'src', 'core'), path.join(work, 'src', 'features')]) {
    for (const name of fs.readdirSync(dir)) fs.utimesSync(path.join(dir, name), past, past);
  }

  authorizeWorkspace(work);
  const engine = new Engine();
  try {
    // Turn 1: Initial cold index + start task
    const tCold0 = performance.now();
    const initial = engine.sync(work);
    const coldMs = performance.now() - tCold0;
    const task = engine.evidence({ workspace: work, operation: 'task_start', task_summary: 'Update calcTotal tax rate and verify checkout/invoice', conversation_id: 'conv-ev-1' });

    // Turn 2: Barrel-aware impact on src/core/pricing.js
    const tImp0 = performance.now();
    const impact = engine.impact({ workspace: work, changed: ['src/core/pricing.js'] });
    const impactMs = performance.now() - tImp0;

    // Turn 3: Edit src/core/pricing.js -> incremental graph sync + record unverified write
    fs.writeFileSync(path.join(work, 'src', 'core', 'pricing.js'), `${pad}export function calcTotal(amount) { return amount * 1.12; }\n`);
    const tInc0 = performance.now();
    const inc = engine.sync(work);
    const incMs = performance.now() - tInc0;
    engine.store.run(
      'INSERT INTO task_activity(workspace_id,task_id,conversation_id,checkpoint_sequence,kind,tool_name,target_hash,outcome,error_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      inc.wsId, task.task_id, 'conv-ev-1', 1, 'file_write', 'edit_file', 'pricing-hash', 'completed', null, new Date().toISOString()
    );
    const beforeVerify = assessTaskIntegrity(engine.store, inc.wsId, { taskId: task.task_id });

    // Turn 4: Compress noisy 151-check failing run output via pilah filter
    const noisyLog = Array.from({ length: 150 }, (_, i) => `✔ feature check #${i + 1} passed (0.3ms)`).join('\n')
      + '\n✖ checkout calculates 12% tax\n  AssertionError: expected 112 got 110\n    at checkout (src/features/checkout.js:2:1)\nℹ tests 151\nℹ pass 150\nℹ fail 1\n';
    const tFilt0 = performance.now();
    const filtered = filterToolOutput(noisyLog);
    const filterMs = performance.now() - tFilt0;

    // Turn 5: Record passing verification run after fix -> integrity transitions INCOMPLETE -> VERIFIED
    engine.store.run(
      'INSERT INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
      'run-ev-pass', inc.wsId, inc.revision, 'pass', '[]', new Date(Date.now() + 1000).toISOString()
    );
    const afterVerify = assessTaskIntegrity(engine.store, inc.wsId, { taskId: task.task_id });

    console.log(JSON.stringify({
      benchmark: 'pilah-edit-verify-300file',
      fixture_files: initial.index.files.length,
      indexing_ms: {
        cold_ms: +coldMs.toFixed(2),
        incremental_after_edit_ms: +incMs.toFixed(2),
        incremental_rebuild: inc.scan_stats.incremental_rebuild,
        parsed_files: inc.scan_stats.parsed_files,
        reused_files: inc.scan_stats.reused_files
      },
      barrel_impact: {
        latency_ms: +impactMs.toFixed(2),
        direct_importers: impact.direct_importers['src/core/pricing.js'],
        barrel_consumers: impact.barrel_consumers['src/core/pricing.js']
      },
      output_filter: {
        latency_ms: +filterMs.toFixed(2),
        raw_chars: filtered.stats.raw_chars,
        filtered_chars: filtered.stats.filtered_chars,
        saved_pct: filtered.stats.saved_pct,
        failure_preserved: filtered.output.includes('AssertionError: expected 112 got 110')
      },
      integrity_lifecycle: {
        after_unverified_edit: beforeVerify.status,
        after_passing_run: afterVerify.status
      },
      disclaimer: 'Deterministic local 300-file Node.js workflow benchmark; not a provider LLM token measurement.'
    }, null, 2));
  } finally {
    engine.close();
  }
} finally {
  for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  fs.rmSync(base, { recursive: true, force: true });
}
