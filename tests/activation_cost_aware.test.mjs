import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classifyTask, evaluateActivationDecision, buildActivationPolicy } from '../src/task-classifier.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';

test('cost-aware activation: unique-symbol renames and exact-string replacements stay native-first', () => {
  const nativeFirstPrompts = [
    'Refactor cross-module shared interface: rename `formatMoney(amount)` to `formatCurrency(amount, currency = "USD")` in `src/core/money.mjs`, update the barrel export in `src/core/index.mjs`, update all consumers and `tests/money.test.mjs`, and verify with `node --test`.',
    'Refactor cross-module shared interface across this 500-file repository: rename `calc(x)` to `scaleValue(x, factor = 2)` in `src/core/shared.mjs`, update all consumers and tests.',
    'Find and replace all occurrences of OLD_API_BASE across the codebase with NEW_API_BASE.',
    'Fix a typo in src/utils.mjs',
  ];
  for (const prompt of nativeFirstPrompts) {
    const cls = classifyTask({ userInput: prompt });
    const decision = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(decision.action, 'native_only', prompt);
    assert.equal(decision.recommendation, 'NOT_NEEDED', prompt);
    assert.equal(decision.injectMessage, null, prompt);
  }
});

test('cost-aware activation: genuine dependency, barrel, transitive, test-impact, and security tasks still activate', () => {
  const complexPrompts = [
    'Modify the shared interface contract in src/core/money.mjs to return an object instead of a string and check barrel export consumers.',
    'Restructure barrel export re-exports in src/core/index.mjs and verify all downstream modules.',
    'Analyze transitive dependency risk and blast radius before changing src/engine.mjs.',
    'Determine which tests and affected tests must run for changes in src/graph.mjs.',
    'Resolve ambiguous dependency resolution across multiple consumer modules.',
    'Rename calc to scaleValue and trace transitive blast radius across downstream packages.',
  ];
  for (const prompt of complexPrompts) {
    const cls = classifyTask({ userInput: prompt });
    const decision = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(decision.action, 'suggest_impact', prompt);
    assert.equal(decision.recommendation, 'RECOMMENDED', prompt);
    assert.match(decision.injectMessage, /pilah_impact/, prompt);
  }

  // Security-sensitive change ALWAYS retains strict impact + verification, even if it mentions rename
  const secCls = classifyTask({ userInput: 'Rename auth middleware helper and update permission authorization checks' });
  const secDecision = evaluateActivationDecision(secCls, { mode: 'always-on', workspaceAuthorized: true });
  assert.equal(secDecision.action, 'suggest_impact_and_verify');
  assert.equal(secDecision.recommendation, 'REQUIRED');
  assert.match(secDecision.injectMessage, /pilah_verify/);
});

test('adversarial classifier audit: public interface, unrelated matches, ambiguous rename, disguised security/migration, and contradictory signals cannot be suppressed', () => {
  const adversarial = [
    { id: 'A1_simple_unique_rename', expectActivate: false, prompt: 'Rename formatMoney to formatCurrency in src/core/money.mjs and consumers.' },
    { id: 'A2_rename_shared_public_interface', expectActivate: true, prompt: 'Rename public exported API method getOrderTotal to computeOrderTotal on the shared public interface used by external callers.' },
    { id: 'A3_rename_transitive_consumers', expectActivate: true, prompt: 'Rename calc to scaleValue and verify all transitive consumers across layers.' },
    { id: 'A4_rename_arch_restructure', expectActivate: true, prompt: 'Rename PaymentAdapter to BillingGateway while restructuring the module architecture.' },
    { id: 'A5_exact_string_unrelated_matches', expectActivate: true, prompt: 'Find and replace exact string "status" with "state" across the codebase where multiple unrelated matches exist.' },
    { id: 'A6_ambiguous_rename', expectActivate: true, prompt: 'Rename ambiguous helper function parse to parseConfig where multiple modules define parse.' },
    { id: 'A7_security_disguised_rename', expectActivate: true, expectCritical: true, prompt: 'Just a quick rename of checkPermission to verifyAccess in auth middleware.' },
    { id: 'A8_schema_migration_routine', expectActivate: true, expectCritical: true, prompt: 'Routine edit: add a column in a database migration for users table.' },
    { id: 'A9_contradictory_signals', expectActivate: true, prompt: 'Simple find and replace of foo to bar, also check blast radius and affected tests.' },
    { id: 'A10_vague_prompt_then_files', expectActivate: true, prompt: 'Clean up the billing code.', changedFiles: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js'] },
  ];
  for (const c of adversarial) {
    const cls = classifyTask({ userInput: c.prompt, changedFiles: c.changedFiles || [] });
    const dec = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(Boolean(dec.injectMessage), c.expectActivate, c.id);
    if (c.expectCritical) assert.equal(cls.complexity, 'CRITICAL', c.id);
  }
});

test('cost-aware activation: deduplicates identical hints, re-evaluates on new changedFiles evidence, and preserves privacy/isolation', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-act-reeng-'));
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR };
  try {
    const ws1 = path.join(temp, 'ws1');
    const ws2 = path.join(temp, 'ws2');
    const data = path.join(temp, 'data');
    fs.mkdirSync(ws1, { recursive: true });
    fs.mkdirSync(ws2, { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    fs.writeFileSync(path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws1)] }));
    process.env.HOME = temp;
    process.env.USERPROFILE = temp;
    process.env.PILAH_DATA_DIR = data;

    // 1. Unique-symbol rename -> zero injection
    const renamePrompt = 'Rename formatMoney to formatCurrency across consumers SECRET_TOKEN_123';
    const r1 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-1', cwd: ws1, workspacePaths: [ws1], lastUserInput: renamePrompt
    }, { baseDir: data });
    assert.deepEqual(r1, {});

    // 2. Same prompt but new meaningful evidence (4+ changedFiles) -> escalates cleanly
    const r2 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-1', cwd: ws1, workspacePaths: [ws1], lastUserInput: renamePrompt,
      changedFiles: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js']
    }, { baseDir: data });
    assert.ok(Array.isArray(r2.injectSteps));
    assert.match(r2.injectSteps[0].systemMessage.systemMessage, /pilah_impact/);

    // 3. Repeat identical escalated event -> deduplicated (no duplicate hint)
    const r3 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-1', cwd: ws1, workspacePaths: [ws1], lastUserInput: renamePrompt,
      changedFiles: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js']
    }, { baseDir: data });
    assert.deepEqual(r3, {});

    // 4. Unauthorized concurrent workspace -> fail-closed
    const r4 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-2', cwd: ws2, workspacePaths: [ws2],
      lastUserInput: 'Analyze transitive blast radius for auth migration'
    }, { baseDir: data });
    assert.deepEqual(r4, {});

    // 5. Verify raw prompt secret was never persisted anywhere under data dir
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const p = path.join(dir, d.name);
      return d.isDirectory() ? walk(p) : [p];
    });
    for (const file of walk(data)) {
      if (file.endsWith('.json') || file.endsWith('.jsonl')) {
        const text = fs.readFileSync(file, 'utf8');
        assert.ok(!text.includes('SECRET_TOKEN_123'), `Raw prompt leaked into ${file}`);
      }
    }

    // 6. buildActivationPolicy stays backward-compatible with evaluateActivationDecision
    const pol = buildActivationPolicy(classifyTask({ userInput: 'Trace transitive dependency blast radius' }), { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(pol.action, 'suggest_impact');
    assert.equal(pol.recommendation, 'RECOMMENDED');
  } finally {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
