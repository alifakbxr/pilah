#!/usr/bin/env node
/**
 * Bounded, deterministic, zero-dependency mutation testing experiment for critical PILAH modules.
 * Operates strictly on an isolated temporary copy of the repository so the working tree is never modified.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

const MUTANTS = [
  {
    id: 'M1_integrity_skip_plan_binding',
    file: 'src/integrity-verifier.mjs',
    fn: 'assessTaskIntegrity',
    operator: 'removed_validation',
    target: 'if (linkedRun.plan_bound_task_id !== taskId) {',
    replacement: 'if (false && linkedRun.plan_bound_task_id !== taskId) {',
    tests: ['tests/task_integrity_bound.test.mjs'],
  },
  {
    id: 'M2_integrity_skip_revision_match',
    file: 'src/integrity-verifier.mjs',
    fn: 'assessTaskIntegrity',
    operator: 'incorrect_revision_comparison',
    target: 'else if (revFields.some(r => r !== effectiveCurrentRevision)) {',
    replacement: 'else if (false && revFields.some(r => r !== effectiveCurrentRevision)) {',
    tests: ['tests/task_integrity_bound.test.mjs'],
  },
  {
    id: 'M3_integrity_allow_empty_criteria',
    file: 'src/integrity-verifier.mjs',
    fn: 'assessTaskIntegrity',
    operator: 'comparison_boundary_change',
    target: 'if (planCriteriaCount === 0) {',
    replacement: 'if (planCriteriaCount < 0) {',
    tests: ['tests/task_integrity_bound.test.mjs'],
  },
  {
    id: 'M4_integrity_skip_checkpoint_mismatch',
    file: 'src/integrity-verifier.mjs',
    fn: 'assessTaskIntegrity',
    operator: 'incorrect_task_filter',
    target: 'if (linkedRun.link_checkpoint_sequence !== activeCheckpointSequence) {',
    replacement: 'if (false && linkedRun.link_checkpoint_sequence !== activeCheckpointSequence) {',
    tests: ['tests/task_integrity_bound.test.mjs'],
  },
  {
    id: 'M5_integrity_skip_post_write_invalidation',
    file: 'src/integrity-verifier.mjs',
    fn: 'assessTaskIntegrity',
    operator: 'removed_failure_propagation',
    target: '} else if (unverifiedWritesAfterLastRun) {',
    replacement: '} else if (false && unverifiedWritesAfterLastRun) {',
    tests: ['tests/task_integrity_bound.test.mjs', 'tests/harness_upgrade.test.mjs'],
  },
  {
    id: 'M6_path_guard_skip_traversal',
    file: 'src/path-guard.mjs',
    fn: 'isSafeRelative',
    operator: 'removed_path_containment',
    target: "!rel.split(/[\\\\/]/).some(p => p === '..')",
    replacement: 'true',
    tests: ['tests/property_stateful.test.mjs', 'tests/security_boundaries.test.mjs'],
  },
  {
    id: 'M7_security_allow_protected_root',
    file: 'src/security.mjs',
    fn: 'isWorkspaceAuthorized',
    operator: 'removed_authorization_check',
    target: 'if (!isProtectedRoot(a)) return true;',
    replacement: 'if (true) return true;',
    tests: ['tests/workspace_trust_boundaries.test.mjs', 'tests/security_boundaries.test.mjs'],
  },
  {
    id: 'M8_graph_allow_unsafe_changed_path',
    file: 'src/graph.mjs',
    fn: 'analyzeImpact',
    operator: 'removed_path_containment',
    target: "if(!isSafeRelative(raw)||shouldIgnore(raw))throw new Error('Unsafe changed path');",
    replacement: "if(false && (!isSafeRelative(raw)||shouldIgnore(raw)))throw new Error('Unsafe changed path');",
    tests: ['tests/core.test.mjs'],
  },
];

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.name === '.git' || ent.name === 'node_modules') continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDir(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}

const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-mutation-'));
const results = [];
try {
  for (const dir of ['src', 'scripts', 'schemas', 'tests']) {
    copyDir(path.join(ROOT, dir), path.join(tempRepo, dir));
  }
  for (const f of ['package.json', 'plugin.json', 'hooks.json', 'mcp_config.json']) {
    if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(tempRepo, f));
  }

  for (const m of MUTANTS) {
    const targetFile = path.join(tempRepo, m.file);
    const original = fs.readFileSync(targetFile, 'utf8');
    if (!original.includes(m.target)) {
      results.push({
        id: m.id,
        file: m.file,
        function: m.fn,
        operator: m.operator,
        applicable: false,
        killed: false,
        equivalent: 'not_applicable',
        runtime_ms: 0,
        detecting_test: null,
      });
      continue;
    }

    fs.writeFileSync(targetFile, original.replace(m.target, m.replacement));
    const start = performance.now();
    const run = spawnSync(process.execPath, ['--test', ...m.tests], {
      cwd: tempRepo,
      encoding: 'utf8',
      timeout: 15000,
    });
    const runtimeMs = Math.round(performance.now() - start);
    fs.writeFileSync(targetFile, original);

    const killed = run.status !== 0;
    const failMatch = (run.stdout + '\n' + run.stderr).match(/✖\s+([^\n]+)/);
    results.push({
      id: m.id,
      file: m.file,
      function: m.fn,
      operator: m.operator,
      applicable: true,
      killed,
      equivalent: killed ? 'non_equivalent' : 'unclassified_survivor',
      runtime_ms: runtimeMs,
      detecting_test: killed ? (failMatch ? failMatch[1].trim() : m.tests[0]) : null,
    });
  }
} finally {
  fs.rmSync(tempRepo, { recursive: true, force: true });
}

const applicable = results.filter(r => r.applicable);
const killed = applicable.filter(r => r.killed);
console.log(JSON.stringify({
  schema: 'pilah-mutation-experiment-v1',
  total_mutants: results.length,
  applicable: applicable.length,
  killed: killed.length,
  survived: applicable.length - killed.length,
  raw_kill_rate: applicable.length ? Number((killed.length / applicable.length).toFixed(4)) : 0,
  note: 'Bounded critical-module mutation experiment; raw kill rate is diagnostic and does not prove absence of defects.',
  results,
}, null, 2));
if (applicable.length !== killed.length) process.exitCode = 1;
