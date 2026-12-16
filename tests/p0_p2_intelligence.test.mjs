import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createGraph, GRAPH_INDEX_VERSION } from '../src/scanner.mjs';
import { Engine } from '../src/engine.mjs';
import { handleSessionHookEvent } from '../src/hook-session.mjs';
import { computeInlineHookImpact, formatInlineUserMarkdown } from '../src/hook-impact.mjs';
import { classifyTask, evaluateActivationDecision } from '../src/task-classifier.mjs';
import { authorizeWorkspace, invalidateWorkspaceCache } from '../src/security.mjs';

test('P1-3: graph resolves monorepo package.json exports, #imports, JSONC tsconfig exact/wildcard aliases, multiline ESM, dynamic imports, CJS re-exports, and chained barrels', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-monorepo-intel-'));
  const home = path.join(root, 'home');
  const ws = path.join(root, 'repo');
  const data = path.join(root, 'data');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PILAH_MODE: process.env.PILAH_MODE };
  let engine;
  try {
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.PILAH_DATA_DIR = data;
    process.env.PILAH_MODE = 'always-on';
    invalidateWorkspaceCache();

    const write = (rel, content) => {
      const full = path.join(ws, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    };

    // Real-world JSONC tsconfig with line comments, block comments, trailing commas, exact & wildcard aliases
    write('tsconfig.json', `{
      // Monorepo compiler config
      "compilerOptions": {
        "baseUrl": ".",
        /* Exact and wildcard path aliases */
        "paths": {
          "@money": ["packages/core/src/money.ts"],
          "@shared/*": ["packages/shared/src/*"],
        },
      },
    }`);

    write('package.json', JSON.stringify({ name: 'acme-monorepo', private: true, workspaces: ['packages/*', 'apps/*'] }));

    // Package 1: @acme/core with exports + #imports + 2-hop barrel chain
    write('packages/core/package.json', JSON.stringify({
      name: '@acme/core',
      exports: {
        '.': { import: './src/index.ts' },
        './money': { import: './src/money.ts' },
        './utils/*': './src/utils/*.ts',
      },
      imports: {
        '#internal/*': './src/internal/*.ts',
      },
    }));
    write('packages/core/src/internal/round.ts', 'export const roundCents = (n: number) => Math.round(n);\n');
    write('packages/core/src/money.ts', `import {\n  roundCents,\n} from '#internal/round';\nexport function formatMoney(v: number) { return String(roundCents(v)); }\n`);
    write('packages/core/src/sub/index.ts', `export {\n  formatMoney,\n} from '../money';\n`);
    write('packages/core/src/index.ts', `export * from './sub/index';\n`);
    write('packages/core/src/utils/tax.ts', `import { formatMoney } from '../money';\nexport const tax = (v: number) => formatMoney(v * 0.1);\n`);

    // Package 2: @acme/shared with CJS re-export
    write('packages/shared/package.json', JSON.stringify({ name: '@acme/shared', main: './src/index.js' }));
    write('packages/shared/src/cjs-reexport.js', `module.exports = require('@acme/core/money');\n`);

    // App consumers using:
    // 1. Cross-package root export (@acme/core -> chained barrel -> money.ts)
    // 2. Cross-package subpath export (@acme/core/money) with multiline import
    // 3. Cross-package wildcard export (@acme/core/utils/tax)
    // 4. Dynamic import with webpack magic comment + template literal
    // 5. Exact tsconfig alias (@money)
    write('apps/web/src/checkout.ts', `import {\n  formatMoney,\n} from '@acme/core';\nexport const render = () => formatMoney(100);\n`);
    write('apps/web/src/invoice.ts', `import {\n  formatMoney,\n} from '@acme/core/money';\nexport const inv = () => formatMoney(200);\n`);
    write('apps/web/src/lazy-billing.ts', `export async function loadBilling() {\n  const m = await import(/* webpackChunkName: "core" */ '@acme/core');\n  return m;\n}\n`);
    write('apps/web/src/exact-alias.ts', `import { formatMoney } from '@money';\nexport const x = formatMoney(5);\n`);
    write('apps/web/src/tax-page.ts', `import { tax } from '@acme/core/utils/tax';\nexport const t = tax(50);\n`);
    write('apps/web/src/cjs-consumer.js', `const m = require('@shared/cjs-reexport');\nmodule.exports = m;\n`);

    authorizeWorkspace(ws);
    engine = new Engine();
    engine.sync(ws);

    assert.equal(GRAPH_INDEX_VERSION, 'pilah-graph-v4');

    const impact = engine.impact({ workspace: ws, changed: ['packages/core/src/money.ts'], depth: 5 });
    const observed = new Set(impact.observed_consumers);

    // Every single cross-package, chained-barrel, dynamic, exact-alias, and CJS consumer MUST be discovered
    for (const expected of [
      'packages/core/src/sub/index.ts',
      'packages/core/src/index.ts',
      'packages/core/src/utils/tax.ts',
      'packages/shared/src/cjs-reexport.js',
      'apps/web/src/checkout.ts',
      'apps/web/src/invoice.ts',
      'apps/web/src/lazy-billing.ts',
      'apps/web/src/exact-alias.ts',
      'apps/web/src/tax-page.ts',
      'apps/web/src/cjs-consumer.js',
    ]) {
      assert.ok(observed.has(expected), `Missing consumer ${expected} in observed: ${[...observed].join(', ')}`);
    }

    // Verify #imports internal dependency reaches money.ts and its downstream consumers
    const internalImpact = engine.impact({ workspace: ws, changed: ['packages/core/src/internal/round.ts'], depth: 5 });
    assert.ok(internalImpact.observed_consumers.includes('packages/core/src/money.ts'), 'Must resolve package.json #internal/* import');
    assert.ok(internalImpact.observed_consumers.includes('apps/web/src/checkout.ts'), 'Must trace #internal/* transitively across monorepo');

    // Verify dynamic-import basis edge exists
    const dynEdge = engine.store.get(
      "SELECT basis FROM edges WHERE workspace_id=? AND source='file:apps/web/src/lazy-billing.ts' AND target='file:packages/core/src/index.ts' AND kind='IMPORTS'",
      engine.store.register(ws)
    );
    assert.equal(dynEdge?.basis, 'dynamic-import');

    // Verify inline hook impact also finds the exact cross-package blast radius
    const inline = computeInlineHookImpact({
      workspaceRoot: ws,
      baseDir: data,
      changedFiles: ['packages/core/src/money.ts'],
      depth: 5,
    });
    assert.equal(inline.status, 'ok');
    const allInline = new Set([...inline.directImporters, ...inline.barrelConsumers, ...inline.transitiveConsumers]);
    assert.ok(allInline.has('apps/web/src/checkout.ts'), 'Inline hook must find chained-barrel cross-package consumer');
    assert.ok(allInline.has('apps/web/src/lazy-billing.ts'), 'Inline hook must find dynamic-import consumer');
    assert.ok(allInline.has('apps/web/src/exact-alias.ts'), 'Inline hook must find exact-alias consumer');
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('P1-2: smarter task-aware activation suppresses read-only security/migration Q&A FP while keeping 100% mutation recall and closing monorepo FN', () => {
  // False-positive suppression: pure read-only questions mentioning security/migration words
  const readOnlyFP = [
    'Explain how JWT authentication works in this repository',
    'Where is the database migration schema defined?',
    'Describe how session cookies and RBAC permissions are validated',
    'What does the tenant isolation middleware do?',
    'Show me how password hashing works',
  ];
  for (const prompt of readOnlyFP) {
    const cls = classifyTask({ userInput: prompt });
    const dec = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(cls.category, 'read_only_question', `Expected read_only_question for: ${prompt}`);
    assert.equal(dec.decision, 'NATIVE_FIRST', `Read-only question must not activate PILAH: ${prompt}`);
    assert.equal(dec.injectMessage, null);
  }

  // Zero false negatives: mutating security/migration prompts MUST stay CRITICAL -> VERIFY_REQUIRED
  const securityTP = [
    'Fix JWT authentication bypass in src/auth.ts',
    'Update database migration schema to add tenant_id',
    'Rotate signing key and harden session cookie flags',
    'Explain and fix the RBAC permission bug in checkout',
  ];
  for (const prompt of securityTP) {
    const cls = classifyTask({ userInput: prompt });
    const dec = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(cls.complexity, 'CRITICAL', `Security mutation must stay CRITICAL: ${prompt}`);
    assert.equal(dec.decision, 'VERIFY_REQUIRED');
    assert.ok(dec.injectMessage);
  }

  // Closed false negatives: monorepo, function signature, path alias, dynamic import
  const monorepoTP = [
    'Change the function signature of formatMoney across workspace packages',
    'Update package.json exports in the monorepo',
    'Refactor tsconfig paths and path aliases in packages/core',
    'Convert static loader to dynamic imports for checkout',
  ];
  for (const prompt of monorepoTP) {
    const cls = classifyTask({ userInput: prompt });
    const dec = evaluateActivationDecision(cls, { mode: 'always-on', workspaceAuthorized: true });
    assert.equal(cls.complexity, 'COMPLEX', `Monorepo/contract prompt must classify COMPLEX: ${prompt}`);
    assert.ok(dec.decision === 'IMPACT_REQUIRED' || dec.decision === 'IMPACT_RECOMMENDED', `Must activate for: ${prompt}`);
    assert.ok(dec.injectMessage);
  }
});

test('P0 + P2-4 + P2-5: PreInvocation gates follow-up invocationNum > 0 in same turn and attaches official metadata.user_markdown', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-cadence-ux-'));
  const home = path.join(root, 'home');
  const ws = path.join(root, 'ws');
  const data = path.join(root, 'data');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PILAH_MODE: process.env.PILAH_MODE };
  let engine;
  try {
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.PILAH_DATA_DIR = data;
    process.env.PILAH_MODE = 'always-on';
    invalidateWorkspaceCache();

    fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
    fs.writeFileSync(path.join(ws, 'package.json'), '{"name":"ux-fixture"}');
    fs.writeFileSync(path.join(ws, 'src', 'core.js'), 'export const calc = () => 1;\n');
    fs.writeFileSync(path.join(ws, 'src', 'app.js'), "import { calc } from './core.js';\nexport const run = () => calc();\n");
    authorizeWorkspace(ws);
    engine = new Engine();
    engine.sync(ws);

    const prompt = 'Change shared public interface in src/core.js across consumers';

    // invocationNum: 0 -> computes inline impact and emits official metadata.user_markdown
    const turn0 = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-cadence-1',
      invocationNum: 0,
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: prompt,
    }, { baseDir: data });

    assert.ok(Array.isArray(turn0.injectSteps) && turn0.injectSteps.length === 1);
    const step = turn0.injectSteps[0];
    assert.deepEqual(Object.keys(turn0), ['injectSteps'], 'Must strictly conform to PreInvocationHookResult');
    assert.match(step.systemMessage.systemMessage, /\[PILAH:IMPACT\]/);
    assert.equal(typeof step.systemMessage.metadata?.user_markdown, 'string');
    assert.match(step.systemMessage.metadata.user_markdown, /\*\*PILAH\*\*/);
    assert.match(step.systemMessage.metadata.user_markdown, /0 MCP calls/);

    // Follow-up model calls in the SAME turn (invocationNum: 1, 2) must exit immediately without allowlist/SQLite I/O
    const allowFile = path.join(home, '.config', 'pilah', 'allowed-workspaces.json');
    const origRead = fs.readFileSync;
    let allowReads = 0;
    fs.readFileSync = (p, ...a) => {
      if (String(p) === allowFile) allowReads++;
      return origRead(p, ...a);
    };
    try {
      const turn1 = handleSessionHookEvent({
        hookEventName: 'PreInvocation',
        conversationId: 'conv-cadence-1',
        invocationNum: 1,
        cwd: ws,
        workspacePaths: [ws],
        lastUserInput: prompt,
      }, { baseDir: data });
      const turn2 = handleSessionHookEvent({
        hookEventName: 'PreInvocation',
        conversationId: 'conv-cadence-1',
        invocationNum: 2,
        cwd: ws,
        workspacePaths: [ws],
        lastUserInput: prompt,
      }, { baseDir: data });
      assert.deepEqual(turn1, {});
      assert.deepEqual(turn2, {});
    } finally {
      fs.readFileSync = origRead;
    }
    assert.equal(allowReads, 0, 'Follow-up invocationNum > 0 in same turn must not re-read allowlist');

    // Routine turn must remain 100% silent (no user_markdown noise)
    const routine = handleSessionHookEvent({
      hookEventName: 'PreInvocation',
      conversationId: 'conv-cadence-1',
      invocationNum: 0,
      cwd: ws,
      workspacePaths: [ws],
      lastUserInput: 'Fix typo in README.md',
    }, { baseDir: data });
    assert.deepEqual(routine, {});

    // Verify formatInlineUserMarkdown fallback format
    assert.match(formatInlineUserMarkdown(null, { critical: true }), /CRITICAL/);
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Audit A/B: full lifecycle PostInvocation preserves cadence hashes, Stop resets for next turn, and no raw prompt persists', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-lifecycle-audit-'));
  const home = path.join(root, 'home');
  const ws = path.join(root, 'ws');
  const data = path.join(root, 'data');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(ws, { recursive: true });
  const prev = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PILAH_DATA_DIR: process.env.PILAH_DATA_DIR, PILAH_MODE: process.env.PILAH_MODE };
  let engine;
  try {
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.PILAH_DATA_DIR = data;
    process.env.PILAH_MODE = 'always-on';
    invalidateWorkspaceCache();

    fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
    fs.writeFileSync(path.join(ws, 'package.json'), '{"name":"lifecycle-audit"}');
    fs.writeFileSync(path.join(ws, 'src', 'core.js'), 'export const calc = () => 1;\n');
    fs.writeFileSync(path.join(ws, 'src', 'app.js'), "import { calc } from './core.js';\nexport const run = () => calc();\n");
    authorizeWorkspace(ws);
    engine = new Engine();
    engine.sync(ws);

    const secretMarker = 'UNIQUE_RAW_PROMPT_TOKEN_987654';
    const prompt = `Change shared public interface in src/core.js (${secretMarker})`;

    // 1. SessionStart
    handleSessionHookEvent({ hookEventName: 'SessionStart', conversationId: 'conv-full-1', cwd: ws, workspacePaths: [ws] }, { baseDir: data });

    // 2. Turn 1, invocationNum 0 -> injects inline impact
    const t1i0 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-full-1', invocationNum: 0, cwd: ws, workspacePaths: [ws], lastUserInput: prompt,
    }, { baseDir: data });
    assert.ok(Array.isArray(t1i0.injectSteps) && t1i0.injectSteps.length === 1);

    // 3. PostInvocation fires after tool calls — MUST preserve last_hint_hash & last_input_hash
    handleSessionHookEvent({
      hookEventName: 'PostInvocation', conversationId: 'conv-full-1', invocationNum: 0, cwd: ws, workspacePaths: [ws],
    }, { baseDir: data });

    // 4. Turn 1, invocationNum 1 -> MUST hit cadence gate (0 duplicate injection, 0 allowlist read)
    const allowFile = path.join(home, '.config', 'pilah', 'allowed-workspaces.json');
    const origRead = fs.readFileSync;
    let allowReads = 0;
    fs.readFileSync = (p, ...a) => {
      if (String(p) === allowFile) allowReads++;
      return origRead(p, ...a);
    };
    try {
      const t1i1 = handleSessionHookEvent({
        hookEventName: 'PreInvocation', conversationId: 'conv-full-1', invocationNum: 1, cwd: ws, workspacePaths: [ws], lastUserInput: prompt,
      }, { baseDir: data });
      assert.deepEqual(t1i1, {}, 'PreInvocation(1) after PostInvocation must hit cadence gate');
    } finally {
      fs.readFileSync = origRead;
    }
    assert.equal(allowReads, 0, 'PreInvocation(1) after PostInvocation must not re-read allowlist');

    // 5. Stop ends Turn 1 -> resets cadence/hint hashes so Turn 2 with same prompt gets fresh impact
    handleSessionHookEvent({
      hookEventName: 'Stop', conversationId: 'conv-full-1', cwd: ws, workspacePaths: [ws], fullyIdle: true,
    }, { baseDir: data });

    const t2i0 = handleSessionHookEvent({
      hookEventName: 'PreInvocation', conversationId: 'conv-full-1', invocationNum: 0, cwd: ws, workspacePaths: [ws], lastUserInput: prompt,
    }, { baseDir: data });
    assert.ok(Array.isArray(t2i0.injectSteps) && t2i0.injectSteps.length === 1, 'Turn 2 after Stop must re-evaluate cleanly');

    // 6. Privacy check: raw prompt must never be persisted anywhere in data dir
    const scanDir = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) scanDir(full);
        else if (ent.name.endsWith('.json')) {
          const raw = fs.readFileSync(full, 'utf8');
          assert.ok(!raw.includes(secretMarker), `Raw prompt leaked into ${full}`);
        }
      }
    };
    scanDir(data);
  } finally {
    engine?.close();
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    invalidateWorkspaceCache();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Audit C: JSONC string preservation, folder-scoped tsconfig aliases, deep export cap, circular deps, import attributes, and path traversal safety', () => {
  // Deeply nested exports object (> 12 levels) must not throw stack overflow
  let deep = './src/index.ts';
  for (let i = 0; i < 20; i++) deep = { default: deep };

  const files = [
    // JSONC with string containing ",}" and "//" + trailing commas + traversal attempt
    {
      path: 'packages/a/tsconfig.json',
      language: 'json',
      text: `{
        // Package A config
        "compilerOptions": {
          "baseUrl": ".",
          "paths": {
            "@/*": ["src/*"],
            "@evil/*": ["../../etc/*"],
          },
        },
        "customNote": "keep,},// and /* inside strings",
      }`,
    },
    {
      path: 'packages/b/tsconfig.json',
      language: 'json',
      text: `{"compilerOptions":{"baseUrl":".","paths":{"@/*":["src/*"]}}}`,
    },
    {
      path: 'packages/deep/package.json',
      language: 'config',
      text: JSON.stringify({ name: '@acme/deep', exports: { '.': deep, './evil': '../../etc/passwd' } }),
    },
    { path: 'packages/a/src/util.ts', language: 'typescript', text: 'export const a = 1;\n' },
    { path: 'packages/b/src/util.ts', language: 'typescript', text: 'export const b = 2;\n' },
    { path: 'packages/a/src/main.ts', language: 'typescript', text: "import { a } from '@/util';\nimport { x } from '@evil/passwd';\nexport const v = a;\n" },
    { path: 'packages/b/src/main.ts', language: 'typescript', text: "import { b } from '@/util';\nexport const v = b;\n" },
    // Circular dependencies + dynamic import with import attributes
    { path: 'packages/a/src/cyc1.ts', language: 'typescript', text: "import { c2 } from './cyc2';\nexport const c1 = 1;\n" },
    { path: 'packages/a/src/cyc2.ts', language: 'typescript', text: "import { c1 } from './cyc1';\nexport const load = () => import('./data.json', { with: { type: 'json' } });\n" },
    { path: 'packages/a/src/data.json', language: 'json', text: '{"ok":true}' },
  ];

  const graph = createGraph({ files });
  const edges = graph.edges.filter((e) => e.kind === 'IMPORTS');

  // Scoped tsconfig: packages/a/src/main.ts -> packages/a/src/util.ts, packages/b/src/main.ts -> packages/b/src/util.ts
  assert.ok(edges.some((e) => e.from === 'file:packages/a/src/main.ts' && e.to === 'file:packages/a/src/util.ts'));
  assert.ok(edges.some((e) => e.from === 'file:packages/b/src/main.ts' && e.to === 'file:packages/b/src/util.ts'));
  assert.ok(!edges.some((e) => e.from === 'file:packages/b/src/main.ts' && e.to === 'file:packages/a/src/util.ts'), 'Package A tsconfig must not hijack Package B @/* alias');
  assert.ok(!edges.some((e) => e.to.includes('etc/passwd')), 'Traversal aliases must never resolve');

  // Dynamic import with import attributes
  const attrEdge = edges.find((e) => e.from === 'file:packages/a/src/cyc2.ts' && e.to === 'file:packages/a/src/data.json');
  assert.equal(attrEdge?.basis, 'dynamic-import');

  // Circular edges both recorded safely
  assert.ok(edges.some((e) => e.from === 'file:packages/a/src/cyc1.ts' && e.to === 'file:packages/a/src/cyc2.ts'));
  assert.ok(edges.some((e) => e.from === 'file:packages/a/src/cyc2.ts' && e.to === 'file:packages/a/src/cyc1.ts'));
});

test('Audit D/E: classifier preserves security recall on mixed prompts and cryptographic signatures, and UX markdown sanitizes backticks', () => {
  // Mixed question + security mutation MUST stay CRITICAL
  const mixed = classifyTask({ userInput: 'Explain how auth works and restrict tenant access' });
  assert.equal(mixed.complexity, 'CRITICAL');
  assert.equal(evaluateActivationDecision(mixed, { mode: 'always-on', workspaceAuthorized: true }).decision, 'VERIFY_REQUIRED');

  // Cryptographic webhook signature MUST stay CRITICAL
  const cryptoSig = classifyTask({ userInput: 'Verify HMAC webhook signature on payment callback' });
  assert.equal(cryptoSig.complexity, 'CRITICAL');

  // Ordinary code method signature MUST stay COMPLEX (not CRITICAL)
  const codeSig = classifyTask({ userInput: 'Change the method signature of formatCurrency across workspace packages' });
  assert.equal(codeSig.complexity, 'COMPLEX');

  // UX markdown sanitizes backticks and newlines
  const md = formatInlineUserMarkdown({
    status: 'ok',
    targets: ['src/`evil`\nfile.ts'],
    directImporters: ['src/a.ts'],
    barrelConsumers: [],
    transitiveConsumers: [],
    affectedTotal: 1,
    relatedTestsTotal: 0,
    stale: false,
  });
  assert.ok(!md.includes('\n'), 'user_markdown must not contain raw newlines');
  assert.ok(!md.includes('``'), 'user_markdown must sanitize embedded backticks in target paths');
});
