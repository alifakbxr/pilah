import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { filterToolOutput, readRawOutputForRecovery } from '../src/output-filter.mjs';
import { compressContextText, deduplicateContextFragments } from '../src/context-compressor.mjs';
import { adviseOrchestration, estimateSubagentTax } from '../src/orchestration-advisor.mjs';
import { buildCompactContinuityPackage, verifyPostCompactState } from '../src/compact-continuity.mjs';
import { readContextSlices } from '../src/context-slices.mjs';
import { Store } from '../src/storage.mjs';
import { startTask, checkpointTask } from '../src/task-continuity.mjs';

const estTokens = chars => (chars > 0 ? Math.max(1, Math.ceil(chars / 4)) : 0);

function measure(name, category, baselineText, fn, verifyFn) {
  const start = performance.now();
  const res = fn();
  const elapsed = Math.round((performance.now() - start) * 100) / 100;
  const baselineChars = typeof baselineText === 'string' ? baselineText.length : baselineText;
  const optimizedChars = typeof res.output === 'string' ? res.output.length : res.optimizedChars;
  const baselineTokens = estTokens(baselineChars);
  const optimizedTokens = estTokens(optimizedChars);
  const savedChars = Math.max(0, baselineChars - optimizedChars);
  const reductionPct = baselineChars > 0 ? Math.round((savedChars / baselineChars) * 1000) / 10 : 0;

  let qualityPreserved = true;
  try {
    verifyFn(res);
  } catch (err) {
    qualityPreserved = false;
    throw new Error(`Invariant failed for "${name}": ${err.message}`);
  }

  return {
    name,
    category,
    baseline_chars: baselineChars,
    optimized_chars: optimizedChars,
    baseline_tokens_est: baselineTokens,
    optimized_tokens_est: optimizedTokens,
    reduction_pct: reductionPct,
    latency_ms: elapsed,
    quality_preserved: qualityPreserved
  };
}

export function runOptimizationSuite() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-opt-bench-'));
  const teeDir = path.join(tmpRoot, 'tee');
  const wsDir = path.join(tmpRoot, 'workspace');
  fs.mkdirSync(wsDir, { recursive: true });
  const results = [];

  try {
    // 1. Test Output Filter + Error Preservation + Tee Recovery (RTK-inspired)
    const testPassLines = Array.from({ length: 120 }, (_, i) => `✔ test case #${i + 1}: validates invariant ${i + 1} (1.${i % 9}ms)`).join('\n');
    const rawTestOutput = `${testPassLines}\n✖ test case #121: AssertionError: expected status 200 to equal 500\n    at src/api/handler.mjs:48:11\nℹ tests 121\nℹ pass 120\nℹ fail 1\n`;
    results.push(measure(
      'test_output_reduction',
      'Layer B: Output Optimization',
      rawTestOutput,
      () => {
        const f = filterToolOutput(rawTestOutput, { command: 'node --test', teeDir });
        return { ...f, output: f.output };
      },
      res => {
        assert.equal(res.kind, 'test_output');
        assert.ok(res.output.includes('AssertionError: expected status 200 to equal 500'));
        assert.ok(res.output.includes('src/api/handler.mjs:48:11'));
        assert.ok(res.recovery_id);
        const recovered = readRawOutputForRecovery(res.recovery_id, { teeDir });
        assert.equal(recovered, rawTestOutput);
      }
    ));

    // 2. Git Log & File Listing Reduction (RTK-inspired)
    const rawGitLog = Array.from({ length: 25 }, (_, i) =>
      `commit ${String(i + 10).padStart(7, 'a')}1234567890abcdef1234567890abcdef\nAuthor: Developer <dev@example.com>\nDate:   Thu Dec 10 08:${String(i).padStart(2, '0')}:00 2026 +0700\n\n    feat(core): implement optimization step ${i + 1}\n    \n    Detailed multi-line commit rationale explaining internal refactoring ${i + 1}.\n`
    ).join('\n');
    results.push(measure(
      'git_log_reduction',
      'Layer B: Output Optimization',
      rawGitLog,
      () => filterToolOutput(rawGitLog, { command: 'git log -n 25' }),
      res => {
        assert.equal(res.kind, 'git_log');
        assert.ok(res.output.includes('feat(core): implement optimization step 1'));
        assert.ok(res.output.includes('feat(core): implement optimization step 25'));
      }
    ));

    const rawLs = 'total 256\n' + Array.from({ length: 45 }, (_, i) =>
      `-rw-r--r--  1 user staff  4096 Dec 10 08:00 module_${String(i).padStart(2, '0')}.mjs`
    ).join('\n');
    results.push(measure(
      'file_listing_reduction',
      'Layer B: Output Optimization',
      rawLs,
      () => filterToolOutput(rawLs, { command: 'ls -la src/' }),
      res => {
        assert.equal(res.kind, 'file_listing');
        assert.ok(res.output.includes('files (45)'));
        assert.ok(res.output.includes('module_00.mjs'));
      }
    ));

    // 2b. Git Status Reduction (RTK-inspired)
    const rawGitStatus = 'On branch feat/v1.5.0\n' + Array.from({ length: 30 }, (_, i) =>
      ` M src/components/widget_${i}.mjs`
    ).join('\n');
    results.push(measure(
      'git_status_reduction',
      'Layer B: Output Optimization',
      rawGitStatus,
      () => filterToolOutput(rawGitStatus, { command: 'git status' }),
      res => {
        assert.equal(res.kind, 'git_status');
        assert.ok(res.output.includes('src/components/ (30):'));
      }
    ));

    // 2c. Build Log Reduction (RTK-inspired)
    const rawBuildLog = Array.from({ length: 80 }, (_, i) => `compiling src/mod_${i}.ts...`).join('\n') +
      '\nsrc/core/index.ts(14,5): error TS2322: Type \'string\' is not assignable to type \'number\'.\nDone in 3.2s\n';
    results.push(measure(
      'build_log_reduction',
      'Layer B: Output Optimization',
      rawBuildLog,
      () => filterToolOutput(rawBuildLog, { command: 'tsc --noEmit' }),
      res => {
        assert.equal(res.kind, 'build_log');
        assert.ok(res.output.includes('error TS2322'));
        assert.ok(res.output.includes('Done in 3.2s'));
      }
    ));

    // 2d. Search Output Reduction (RTK-inspired)
    const rawSearch = Array.from({ length: 40 }, (_, i) =>
      `src/engine.mjs:${i + 10}: const val_${i} = findTargetSymbol(workspaceRoot, config, options);`
    ).join('\n');
    results.push(measure(
      'search_output_reduction',
      'Layer B: Output Optimization',
      rawSearch,
      () => filterToolOutput(rawSearch, { command: 'rg findTargetSymbol' }),
      res => {
        assert.equal(res.kind, 'search_output');
        assert.ok(res.output.includes('src/engine.mjs (40 matches)'));
      }
    ));

    // 2e. Package Meta Reduction (RTK-inspired)
    const rawPkgTree = 'my-app@1.5.0\n' + Array.from({ length: 35 }, (_, i) =>
      i % 5 === 0 ? `├── top-pkg-${i}@1.0.0` : `│   ├── nested-dep-${i}@2.1.0`
    ).join('\n') + '\nnpm WARN deprecated old-lib@0.1.0: use new-lib\n';
    results.push(measure(
      'package_meta_reduction',
      'Layer B: Output Optimization',
      rawPkgTree,
      () => filterToolOutput(rawPkgTree, { command: 'npm ls' }),
      res => {
        assert.equal(res.kind, 'package_meta');
        assert.ok(res.output.includes('npm WARN deprecated old-lib@0.1.0'));
        assert.ok(res.output.includes('top-pkg-0@1.0.0'));
      }
    ));

    // 3. Semantic Instruction Compression (Caveman-inspired)
    const rawInstruction = [
      '------------------------------------------------------------',
      'Please note that in order to successfully complete this engineering task, it is important to note that you should essentially follow the architectural conventions.',
      '',
      '',
      'Make sure that you always verify file paths cleanly.',
      '============================================================',
      'CRITICAL SECURITY RULE: NEVER bypass authentication or expose API secrets in client logs.',
      '',
      'In order to run the test suite without overhead, basically execute:',
      '```bash',
      'node --test tests/core.test.mjs',
      '```',
      'It should be noted that modifying `src/storage.mjs` requires running `pilah_impact` first.'
    ].join('\n');
    results.push(measure(
      'semantic_instruction_compression',
      'Layer A: Input Optimization',
      rawInstruction,
      () => compressContextText(rawInstruction, { level: 'dense' }),
      res => {
        assert.ok(res.output.includes('CRITICAL SECURITY RULE: NEVER bypass authentication or expose API secrets in client logs.'));
        assert.ok(res.output.includes('node --test tests/core.test.mjs'));
        assert.ok(res.output.includes('`src/storage.mjs`'));
        assert.ok(res.output.includes('`pilah_impact`'));
      }
    ));

    // 4. Context Fragment Deduplication across Multi-Turn Sessions
    const fileChunkA = Array.from({ length: 30 }, (_, i) => `export function helper_${i}(x) { return x * ${i + 1}; }`).join('\n');
    const fileChunkB = Array.from({ length: 30 }, (_, i) => `export function validator_${i}(v) { return Boolean(v); }`).join('\n');
    const repeatedSessionFragments = [
      { id: 'src/helper.mjs', range: '1-30', content: fileChunkA },
      { id: 'src/validator.mjs', range: '1-30', content: fileChunkB },
      { id: 'src/helper.mjs', range: '1-30', content: fileChunkA },
      { id: 'src/validator.mjs', range: '1-30', content: fileChunkB },
      { id: 'src/helper.mjs', range: '1-30', content: fileChunkA }
    ];
    const baselineFragChars = repeatedSessionFragments.reduce((n, f) => n + f.content.length, 0);
    results.push(measure(
      'context_fragment_deduplication',
      'Layer C: Context Deduplication',
      baselineFragChars,
      () => {
        const d = deduplicateContextFragments(repeatedSessionFragments);
        return { ...d, optimizedChars: d.output_chars };
      },
      res => {
        assert.equal(res.deduplicated_count, 3);
        assert.ok(res.fragments[2].content.includes('[Already in context: src/helper.mjs:1-30'));
      }
    ));

    // 5. Targeted Slices vs Full-File Reads (AGY Fast-inspired)
    const bigSourceFile = Array.from({ length: 240 }, (_, i) =>
      `// Line ${i + 1}: business implementation logic padding for realistic benchmark size\nexport const VAL_${i + 1} = ${i + 1};`
    ).join('\n');
    const targetFilePath = path.join(wsDir, 'large-module.mjs');
    fs.writeFileSync(targetFilePath, bigSourceFile);
    results.push(measure(
      'targeted_slices_vs_full_read',
      'Layer C: Context Retrieval',
      bigSourceFile,
      () => {
        const sliced = readContextSlices(wsDir, ['large-module.mjs:10-20']);
        return { ...sliced, output: sliced.slices[0].content };
      },
      res => {
        assert.equal(res.slices.length, 1);
        assert.ok(res.output.includes('VAL_6'));
      }
    ));

    // 6. Subagent Tax Guard (Single-Agent vs Wasteful Parallel Swarm)
    const wastefulSwarmTax = estimateSubagentTax({ workerCount: 4, independent: false });
    results.push(measure(
      'subagent_tax_avoidance',
      'Phase 5: Agent Efficiency',
      wastefulSwarmTax.multi_agent_tokens * 4,
      () => {
        const advice = adviseOrchestration({
          workstreams: ['edit auth', 'update auth tests'],
          dependencies: 'high',
          file_ownership: 'shared',
          available_commands: ['/swarm', '@subagent'],
          tier: 'pro',
          surface: 'cli'
        });
        return { advice, optimizedChars: advice.subagent_tax.single_agent_tokens * 4 };
      },
      res => {
        assert.equal(res.advice.recommended, 'single-agent');
        assert.equal(res.advice.subagent_tax.worthwhile, false);
        assert.equal(res.advice.subagent_budget.max_parallel_workers, 0);
      }
    ));

    // 7. Compact Continuity Package vs Raw Transcript Injection
    const store = new Store(path.join(tmpRoot, 'pilah.sqlite'));
    const wsId = store.register(wsDir);
    const rawMultiTurnHistory = Array.from({ length: 18 }, (_, i) =>
      `[Turn ${i + 1}] Assistant analyzed 4 files, ran lint checks, reviewed output, discussed alternative approaches, and noted intermediate diagnostic logs... ` + 'x'.repeat(280)
    ).join('\n');
    const started = startTask(store, wsId, {
      goal: 'Implement token optimization engine & verify regression suite',
      phase: 'verification',
      acceptanceCriteria: ['npm test passes']
    });
    checkpointTask(store, wsId, {
      taskId: started.task_id,
      expectedVersion: 1,
      sourceRevision: 'abc1234',
      completed: ['Added output reducers'],
      pending: ['Run regression tests'],
      decisions: ['Zero external runtime deps'],
      nextAction: 'Run npm test'
    });
    results.push(measure(
      'compact_continuity_package',
      'Phase 7: Compact Continuity',
      rawMultiTurnHistory,
      () => {
        const pkg = buildCompactContinuityPackage(store, wsId, {
          taskId: started.task_id,
          activeFiles: ['large-module.mjs']
        });
        const verify = verifyPostCompactState(pkg, wsDir);
        return { pkg, verify, output: pkg.rendered };
      },
      res => {
        assert.ok(res.output.includes('GOAL: Implement token optimization engine'));
        assert.ok(res.output.includes('Zero external runtime deps'));
        assert.equal(res.verify.verified_files[0], 'large-module.mjs');
      }
    ));
    store.close();

    const totalBaselineChars = results.reduce((n, r) => n + r.baseline_chars, 0);
    const totalOptimizedChars = results.reduce((n, r) => n + r.optimized_chars, 0);
    const totalBaselineTokens = results.reduce((n, r) => n + r.baseline_tokens_est, 0);
    const totalOptimizedTokens = results.reduce((n, r) => n + r.optimized_tokens_est, 0);
    const aggregateReductionPct = totalBaselineTokens > 0
      ? Math.round(((totalBaselineTokens - totalOptimizedTokens) / totalBaselineTokens) * 1000) / 10
      : 0;

    return {
      schema: 'pilah-optimization-benchmark-v1',
      timestamp: new Date().toISOString(),
      environment: { node: process.version, platform: process.platform, arch: process.arch },
      workloads: results,
      aggregate: {
        workload_count: results.length,
        total_baseline_chars: totalBaselineChars,
        total_optimized_chars: totalOptimizedChars,
        total_baseline_tokens_est: totalBaselineTokens,
        total_optimized_tokens_est: totalOptimizedTokens,
        token_estimation_method: 'ceil(chars/4)_local_heuristic',
        weighted_reduction_pct: aggregateReductionPct,
        all_invariants_preserved: results.every(r => r.quality_preserved)
      },
      disclaimer: 'All numbers reflect measured local deterministic Node.js payload character/token conversions (ceil(chars/4)) across synthetic fixtures; not provider Gemini billing figures.'
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('optimization-suite.mjs')) {
  console.log(JSON.stringify(runOptimizationSuite(), null, 2));
}
