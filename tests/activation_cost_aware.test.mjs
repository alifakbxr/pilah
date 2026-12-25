import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classifyTask, evaluateActivationDecision, buildActivationPolicy } from '../src/task-classifier.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';

test('cost-aware activation: unique-symbol renames and exact-string replacements stay native-first', () => {
  const nativeFirstPrompts = [
    'Rename `formatMoney(amount)` to `formatCurrency(amount, currency = "USD")` in `src/core/money.mjs` and update its callers.',
    'Rename `calc(x)` to `scaleValue(x, factor = 2)` in `src/core/shared.mjs` and update consumers.',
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
    assert.ok(['RECOMMENDED', 'REQUIRED'].includes(decision.recommendation), prompt);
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
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PILAH_MODE: process.env.PILAH_MODE };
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
    process.env.PILAH_MODE = 'always-on';

    // 1. Unique-symbol rename -> zero injection (use non-security canary string for privacy check)
    const renamePrompt = 'Rename formatMoney to formatCurrency across consumers PRIVATE_CANARY_123';
    const r1 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-1', cwd: ws1, workspacePaths: [ws1], lastUserInput: renamePrompt
    }, { baseDir: data });
    assert.deepEqual(r1, {});

    // 2. Same prompt with 4 unindexed changedFiles (COMPLEX) -> suppressed under strict inline-only mode (no lazy-MCP fallback)
    const r2 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-1', cwd: ws1, workspacePaths: [ws1], lastUserInput: renamePrompt,
      changedFiles: ['src/a.js', 'src/b.js', 'src/c.js', 'src/d.js']
    }, { baseDir: data });
    assert.deepEqual(r2, {});

    // 3. Repeat identical event -> stays silent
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
        assert.ok(!text.includes('PRIVATE_CANARY_123'), `Raw prompt leaked into ${file}`);
      }
    }

    // 6. buildActivationPolicy stays backward-compatible with evaluateActivationDecision
    const pol = buildActivationPolicy(classifyTask({ userInput: 'Trace transitive dependency blast radius' }), { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(pol.action, 'suggest_impact');
    assert.ok(['RECOMMENDED', 'REQUIRED'].includes(pol.recommendation));
    assert.ok(['IMPACT_RECOMMENDED', 'IMPACT_REQUIRED'].includes(pol.decision));

    // 7. >20 changed files: reordering 25 files deduplicates cleanly; adding file #26 triggers re-evaluation
    const files25 = Array.from({ length: 25 }, (_, i) => `src/mod_${String(i).padStart(2, '0')}.mjs`);
    const reordered25 = [...files25].reverse();
    const m1 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-many', cwd: ws1, workspacePaths: [ws1],
      lastUserInput: 'Update module consumers', changedFiles: files25,
    }, { baseDir: data });
    assert.ok(Array.isArray(m1.injectSteps));
    assert.match(m1.injectSteps[0].systemMessage.systemMessage, /pilah brief/);
    assert.doesNotMatch(m1.injectSteps[0].systemMessage.systemMessage, /call_mcp_tool/);
    const m2 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-many', cwd: ws1, workspacePaths: [ws1],
      lastUserInput: 'Update module consumers', changedFiles: reordered25,
    }, { baseDir: data });
    assert.deepEqual(m2, {}, 'Reordered 25-file list must deduplicate without duplicate hints');
    const m3 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-many', cwd: ws1, workspacePaths: [ws1],
      lastUserInput: 'Update module consumers', changedFiles: [...files25, 'src/mod_25.mjs'],
    }, { baseDir: data });
    assert.ok(Array.isArray(m3.injectSteps), 'Adding file #26 beyond 20-file mark must re-evaluate');
    assert.match(m3.injectSteps[0].systemMessage.systemMessage, /pilah brief/);
  } finally {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('evidence-gated engine: compound security identifiers, shared contracts, file-path security escalation, and explicit missing evidence', () => {
  const mustEscalate = [
    { p: 'Rename getOrder to fetchOrder on a shared interface.', critical: false },
    { p: 'Rename a public exported function formatDate to formatIsoDate.', critical: false },
    { p: 'Rename parsePrice to parseAmount consumed by external modules.', critical: false },
    { p: 'Rename buildUrl to createUrl on a public method used by multiple packages.', critical: false },
    { p: 'Rename formatMoney to formatCurrency while changing its return behavior to an object.', critical: false },
    { p: 'Rename calc to scaleValue across a barrel export.', critical: false },
    { p: 'Update checkUserPermission helper in src/guard.mjs.', critical: true },
    { p: 'Modify AccessControlGuard to skip empty headers.', critical: true },
    { p: 'Adjust verify_csrf_token logic in src/http.mjs.', critical: true },
    { p: 'Update auth-middleware handling for guests.', critical: true },
    { p: 'Fix rbac and jwt validation in src/session.mjs.', critical: true },
    { p: 'Change hmac signing key rotation and password hashing.', critical: true },
    { p: 'Restrict who can access tenant records in the billing endpoint.', critical: true },
    { p: 'Find and replace "get" with "fetch" in public exported functions across multiple packages.', critical: false },
  ];
  for (const x of mustEscalate) {
    const cls = classifyTask({ userInput: x.p });
    const dec = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.ok(Boolean(dec.injectMessage), x.p);
    assert.ok(Array.isArray(dec.evidence.missing) && dec.evidence.missing.includes('changed_files'));
    assert.equal(dec.verification_state, 'not_verified');
    if (x.critical) {
      assert.equal(cls.complexity, 'CRITICAL', x.p);
      assert.equal(dec.decision, 'VERIFY_REQUIRED', x.p);
    }
  }

  // Vague prompt + security-sensitive changedFile escalates to CRITICAL / VERIFY_REQUIRED
  const fileSecCls = classifyTask({ userInput: 'Clean up helper', changedFiles: ['src/auth/jwtGuard.mjs'] });
  const fileSecDec = evaluateActivationDecision(fileSecCls, { mode: 'always-on', workspaceAuthorized: true });
  assert.equal(fileSecCls.complexity, 'CRITICAL');
  assert.equal(fileSecDec.decision, 'VERIFY_REQUIRED');
  assert.match(fileSecDec.injectMessage, /run pilah_impact\(workspace,changed\)/);
  assert.match(fileSecDec.injectMessage, /use pilah_verify only when persisting/);
});

test('deep transitive impact supports depth 5-6 without validation retry and tracks duplicate cache hits', async () => {
  const { Engine } = await import('../src/engine.mjs');
  const { validateArgs } = await import('../src/tools.mjs');
  validateArgs('pilah_impact', { workspace: '/tmp/ws', changed: ['src/a.mjs'], depth: 5 });
  validateArgs('pilah_impact', { workspace: '/tmp/ws', changed: ['src/a.mjs'], depth: 6 });
  assert.throws(() => validateArgs('pilah_impact', { workspace: '/tmp/ws', changed: ['src/a.mjs'], depth: 7 }));

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-4hop-inc-'));
  const prevHome = process.env.HOME;
  const prevData = process.env.PILAH_DATA_DIR;
  try {
    const ws = path.join(temp, 'repo');
    fs.mkdirSync(path.join(ws, 'src', 'core'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'src', 'domain'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'src', 'services'), { recursive: true });
    fs.mkdirSync(path.join(ws, 'src', 'features'), { recursive: true });
    fs.mkdirSync(path.join(temp, '.config', 'pilah'), { recursive: true });
    fs.writeFileSync(path.join(ws, 'package.json'), '{"name":"hop4","type":"module"}');
    fs.writeFileSync(path.join(ws, 'src', 'core', 'rate.mjs'), 'export function getTaxRate() { return 0.1; }\n');
    // Aliased re-export hides original symbol name from simple symbol grep
    fs.writeFileSync(path.join(ws, 'src', 'core', 'index.mjs'), 'export { getTaxRate as resolveRate } from "./rate.mjs";\n');
    fs.writeFileSync(path.join(ws, 'src', 'domain', 'tax.mjs'), 'import { resolveRate } from "../core/index.mjs";\nexport const computeTax = (a) => a * resolveRate();\n');
    fs.writeFileSync(path.join(ws, 'src', 'services', 'pricing.mjs'), 'import { computeTax } from "../domain/tax.mjs";\nexport const computeTotal = (a) => a + computeTax(a);\n');
    fs.writeFileSync(path.join(ws, 'src', 'features', 'checkout.mjs'), 'import { computeTotal } from "../services/pricing.mjs";\nexport const checkout = (a) => computeTotal(a);\n');
    fs.writeFileSync(path.join(temp, '.config', 'pilah', 'allowed-workspaces.json'), JSON.stringify({ version: 1, allowed: [fs.realpathSync(ws)] }));
    process.env.HOME = temp;
    process.env.PILAH_DATA_DIR = path.join(temp, 'data');

    const engine = new Engine();
    try {
      const r1 = engine.impact({ workspace: ws, changed: ['src/core/rate.mjs'], depth: 5 });
      const paths = r1.affected.map((x) => x.path);
      assert.ok(paths.includes('src/core/index.mjs'));
      assert.ok(paths.includes('src/domain/tax.mjs'));
      assert.ok(paths.includes('src/services/pricing.mjs'));
      assert.ok(paths.includes('src/features/checkout.mjs'), 'depth=5 must traverse 4-hop aliased re-export chain');
      assert.equal(engine.getImpactCacheStats().misses, 1);
      assert.equal(engine.getImpactCacheStats().hits, 0);

      const r2 = engine.impact({ workspace: ws, changed: ['src/core/rate.mjs'], depth: 5 });
      assert.deepEqual(r2, r1);
      assert.equal(engine.getImpactCacheStats().hits, 1);
    } finally {
      engine.close();
    }
  } finally {
    process.env.HOME = prevHome;
    process.env.PILAH_DATA_DIR = prevData;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
