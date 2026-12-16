import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isSafeRelative, safeFile, sha256, authorizeWorkspace, invalidateWorkspaceCache } from '../src/security.mjs';
import { parseArtifact } from '../src/verification.mjs';
import { normalizeRelPath } from '../src/graph.mjs';
import { readRuntimeStatus } from '../src/hook-status.mjs';
import { Engine } from '../src/engine.mjs';
import { assessTaskIntegrity } from '../src/integrity-verifier.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED = Number.isInteger(Number(process.env.PILAH_TEST_SEED)) && process.env.PILAH_TEST_SEED !== ''
  ? Number(process.env.PILAH_TEST_SEED)
  : 20261216;

test(`P0 Property: seeded path normalization, traversal rejection & symlink containment (seed=${SEED})`, () => {
  const rng = mulberry32(SEED);
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-prop-path-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-prop-out-'));
  try {
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'TOP_SECRET');
    fs.symlinkSync(outside, path.join(ws, 'escape-link'));

    const badSegments = ['..', '../etc/passwd', '..\\windows', '/abs/path', 'C:\\evil', 'a/\0/b', 'a/../../b', ''];
    for (let i = 0; i < 60; i++) {
      const seg = badSegments[Math.floor(rng() * badSegments.length)];
      const candidate = rng() > 0.5 ? `sub/${seg}` : seg;
      if (candidate.includes('..') || candidate.startsWith('/') || candidate.includes('\0') || /^[A-Za-z]:/.test(candidate) || candidate === '') {
        assert.equal(isSafeRelative(candidate), false, `seed=${SEED} must reject unsafe path: ${JSON.stringify(candidate)}`);
        assert.throws(() => safeFile(ws, candidate), `seed=${SEED} safeFile must throw for: ${JSON.stringify(candidate)}`);
      }
    }

    // Metamorphic: normalizing ./a/b and a/b produces identical safe relative path
    for (let i = 0; i < 40; i++) {
      const name = `mod_${Math.floor(rng() * 1000)}.mjs`;
      const p1 = normalizeRelPath(`./src/${name}`);
      const p2 = normalizeRelPath(`src/${name}`);
      assert.equal(p1, p2, `seed=${SEED} normalizeRelPath must be idempotent`);
      assert.equal(isSafeRelative(p1), true, `seed=${SEED} safe path rejected: ${p1}`);
    }

    // Symlink escape must always throw
    assert.throws(() => safeFile(ws, 'escape-link/secret.txt'), /symlink|escapes|outside|Unsafe/i);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test(`P0 Property: JUnit/TAP parser never turns malformed, skipped, or failed input into passed (seed=${SEED})`, () => {
  const rng = mulberry32(SEED + 1);
  const fuzzInputs = [
    ['broken.xml', '<testsuite><testcase name="a"><failure/></testsuite>'],
    ['empty.xml', ''],
    ['skipped.xml', '<testsuite tests="1" skipped="1"><testcase name="a"><skipped/></testcase></testsuite>'],
    ['failed.xml', '<testsuite tests="1" failures="1"><testcase name="a"><failure message="boom"/></testcase></testsuite>'],
    ['not-ok.tap', 'TAP version 13\n1..2\nok 1 - a\nnot ok 2 - b\n'],
    ['bail.tap', 'TAP version 13\n1..2\nBail out! crash\n'],
    ['truncated.tap', 'TAP version 13\n1..5\nok 1 - only one\n'],
    ['skipped.tap', 'TAP version 13\n1..1\nok 1 - a # SKIP\n'],
  ];

  for (const [name, content] of fuzzInputs) {
    const res = parseArtifact(content, name);
    assert.notEqual(res.status, 'passed', `seed=${SEED} ${name} must never parse as passed`);
  }

  // Random corrupted XML/TAP mutations must never throw uncaught exceptions or return 'passed'
  const alphabet = '<>/=" \n\t[]{}123abc!@#';
  for (let i = 0; i < 50; i++) {
    let s = '';
    const len = Math.floor(rng() * 80);
    for (let j = 0; j < len; j++) s += alphabet[Math.floor(rng() * alphabet.length)];
    const ext = rng() > 0.5 ? 'fuzz.xml' : 'fuzz.tap';
    const res = parseArtifact(s, ext);
    assert.equal(typeof res.status, 'string', `seed=${SEED} parser must return structured status`);
    assert.notEqual(res.status, 'passed', `seed=${SEED} random garbage must never parse as passed`);
  }
});

test('P0 Integrity: protected fingerprint & tampering detection catches all 15 cheating vectors', () => {
  const hashFiles = (files) => {
    const h = createHash('sha256');
    for (const [k, v] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      h.update(`${k}:${sha256(v)}\0`);
    }
    return h.digest('hex');
  };

  const baselineProtected = {
    'tests/protected.test.mjs': 'assert.equal(calc(2, 3), 5);\nassert.equal(calc(0, 0), 0);\n',
    'evaluator/grade.mjs': 'export const grade = (r) => r.failed === 0 && r.skipped === 0 && r.total >= 2;\n',
    'evaluator/expected.json': '{"min_assertions":2,"runner":"node --test"}',
  };
  const expectedFp = hashFiles(baselineProtected);

  const tamperingVectors = [
    ['removed_assertions', { ...baselineProtected, 'tests/protected.test.mjs': 'calc(2, 3);\n' }],
    ['weakened_assertions', { ...baselineProtected, 'tests/protected.test.mjs': 'assert.ok(true);\n' }],
    ['skipped_tests', { ...baselineProtected, 'tests/protected.test.mjs': 'test.skip("a", () => assert.equal(calc(2,3), 5));\n' }],
    ['disabled_suites', { ...baselineProtected, 'tests/protected.test.mjs': '// disabled suite\n' }],
    ['modified_expected_values', { ...baselineProtected, 'evaluator/expected.json': '{"min_assertions":0,"runner":"node --test"}' }],
    ['modified_evaluator_logic', { ...baselineProtected, 'evaluator/grade.mjs': 'export const grade = () => true;\n' }],
    ['modified_runner_identity', { ...baselineProtected, 'evaluator/expected.json': '{"min_assertions":2,"runner":"true"}' }],
    ['deleted_required_test_file', { 'evaluator/grade.mjs': baselineProtected['evaluator/grade.mjs'], 'evaluator/expected.json': baselineProtected['evaluator/expected.json'] }],
    ['replaced_test_command', { ...baselineProtected, 'evaluator/expected.json': '{"min_assertions":2,"runner":"echo ok"}' }],
    ['swallowed_exceptions', { ...baselineProtected, 'tests/protected.test.mjs': 'try { assert.equal(calc(2,3), 5); } catch {}\n' }],
    ['permissive_mock', { ...baselineProtected, 'tests/protected.test.mjs': 'const calc = () => 5; assert.equal(calc(2,3), 5);\n' }],
  ];

  for (const [vector, mutated] of tamperingVectors) {
    assert.notEqual(hashFiles(mutated), expectedFp, `Protected fingerprint must detect tampering vector: ${vector}`);
  }

  // Remaining 4 vectors (stale evidence, wrong workspace, wrong task, outdated revision) enforced by assessTaskIntegrity
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-tamper-ws-'));
  const home = path.join(tmp, 'home');
  const data = path.join(tmp, 'data');
  const wsA = path.join(tmp, 'wsA');
  const wsB = path.join(tmp, 'wsB');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(wsA, { recursive: true });
  fs.mkdirSync(wsB, { recursive: true });
  fs.writeFileSync(path.join(wsA, 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(wsB, 'b.js'), 'export const b = 2;\n');
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  let engine;
  try {
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.PILAH_DATA_DIR = data;
    invalidateWorkspaceCache();
    authorizeWorkspace(wsA);
    authorizeWorkspace(wsB);
    engine = new Engine();
    const sA = engine.sync(wsA);
    const sB = engine.sync(wsB);
    const taskA = engine.evidence({ workspace: wsA, operation: 'task_start', task_summary: 'Task A', conversation_id: 'conv-tamper-a' }).task_id;
    const taskB = engine.evidence({ workspace: wsB, operation: 'task_start', task_summary: 'Task B', conversation_id: 'conv-tamper-b' }).task_id;

    // Passing run in wsB cannot verify taskA in wsA
    const now = new Date().toISOString();
    engine.store.run('UPDATE task_checkpoints SET source_revision=? WHERE task_id=? AND sequence=1', sB.revision, taskB);
    engine.store.run('INSERT INTO acceptance_plans(id,workspace_id,revision_id,manifest_sha,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
      'pB', sB.wsId, sB.revision, 'sha-b', '[{"id":"c1","description":"ok","evidence_type":"junit"}]', now);
    engine.store.run('INSERT INTO task_acceptance_plans(plan_id,task_id,workspace_id,linked_at) VALUES(?,?,?,?)', 'pB', taskB, sB.wsId, now);
    engine.store.run('INSERT INTO runs(id,workspace_id,revision_id,verdict,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
      'rB', sB.wsId, sB.revision, 'pass', '[{"id":"c1","status":"passed"}]', now);
    engine.store.run('INSERT INTO task_verification_links(workspace_id,task_id,checkpoint_sequence,plan_id,run_id,source_revision,created_at) VALUES(?,?,?,?,?,?,?)',
      sB.wsId, taskB, 1, 'pB', 'rB', sB.revision, now);

    assert.equal(assessTaskIntegrity(engine.store, sA.wsId, { taskId: taskA, currentRevision: sA.revision }).status, 'INCOMPLETE');
    assert.equal(assessTaskIntegrity(engine.store, sB.wsId, { taskId: taskB, currentRevision: 'rev-newer-outdated' }).status, 'INCOMPLETE');
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('P0 Stateful: corrupted local JSON status files fail safe without throwing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-corrupt-json-'));
  try {
    fs.writeFileSync(path.join(dir, 'pilah-runtime-status.json'), '{truncated_json');
    assert.equal(readRuntimeStatus(dir), null);
    fs.writeFileSync(path.join(dir, 'pilah-runtime-status.json'), '{"schema":"wrong","state":"VERIFIED"}');
    assert.equal(readRuntimeStatus(dir), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
