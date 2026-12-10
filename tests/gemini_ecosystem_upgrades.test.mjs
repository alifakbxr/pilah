import test from 'node:test';
import assert from 'node:assert/strict';
import { detectToolCallLoop } from '../src/task-audit.mjs';
import { maskToolOutputHistory } from '../src/output-filter.mjs';
import { getModelProfile, GEMINI_MODEL_PROFILES } from '../src/tokens.mjs';
import { analyzeCacheAndEfficiency } from '../src/efficiency-engine.mjs';
import { adviseOrchestration } from '../src/orchestration-advisor.mjs';
import { assessVisualQaReport } from '../src/browser-evidence.mjs';
import { distillCodeSlice } from '../src/context-slices.mjs';
import { getMcpAppHtml } from '../src/mcp-app.mjs';
import { generateManagedAgentManifest } from '../src/managed-agent-manifest.mjs';

test('P0: detectToolCallLoop distinguishes productive 20-file batch from stuck identical loop', () => {
  const batchEvents = Array.from({ length: 20 }, (_, i) => ({
    tool: 'edit_file',
    args: { path: `src/mod-${i}.mjs`, line: 10 },
    status: 'ok',
  }));
  const batchResult = detectToolCallLoop(batchEvents);
  assert.equal(batchResult.loop_detected, false);

  const stuckEvents = Array.from({ length: 5 }, () => ({
    tool: 'edit_file',
    args: { path: 'src/app.mjs', target: 'foo' },
    status: 'error',
  }));
  const stuckResult = detectToolCallLoop(stuckEvents);
  assert.equal(stuckResult.loop_detected, true);
  assert.equal(stuckResult.loop_type, 'identical_tool_loop');
  assert.equal(stuckResult.count, 5);
});

test('P0: detectToolCallLoop catches alternating edit/test retry cycles', () => {
  const alternating = [];
  for (let i = 0; i < 4; i++) {
    alternating.push({ tool: 'edit_file', args: { path: 'src/a.mjs', line: 12 }, status: 'ok' });
    alternating.push({ tool: 'run_command', args: { cmd: 'npm test' }, status: 'exit_1' });
  }
  const res = detectToolCallLoop(alternating);
  assert.equal(res.loop_detected, true);
  assert.equal(res.loop_type, 'alternating_cycle_loop');
});

test('P0: maskToolOutputHistory preserves latest turn, exempt tools, and error lines while masking older bulk', () => {
  const bigOk = 'ok line\n'.repeat(2500);
  const bigErr = 'ok line\nFAIL tests/unit.test.mjs: assertion failed\n' + 'ok line\n'.repeat(2500);
  const turns = [
    { tool: 'read_file', output: bigOk },
    { tool: 'activate_skill', output: bigOk },
    { tool: 'run_command', output: bigErr },
    { tool: 'read_file', output: bigOk },
    { tool: 'read_file', output: 'latest turn output' },
  ];
  const res = maskToolOutputHistory(turns, {
    protectionThresholdTokens: 1000,
    minPrunableTokens: 1000,
    protectLatestTurn: true,
  });
  assert.equal(res.maskedCount, 1);
  assert.ok(res.tokensSaved > 0);
  assert.match(res.turns[0].output, /^\[tool_output_masked: read_file/);
  assert.equal(res.turns[1].output, bigOk, 'exempt tool must not be masked');
  assert.equal(res.turns[2].output, bigErr, 'output with error lines must not be masked');
  assert.equal(res.turns[4].output, 'latest turn output', 'latest turn must be protected');
});

test('P0: Gemini 4/3.5 model profiles integrate into efficiency engine', () => {
  assert.equal(GEMINI_MODEL_PROFILES['gemini-4-carbon'].context_window_tokens, 1_000_000);
  assert.equal(getModelProfile('gemini-4-hydrogen').recommended_subagent_cap, 4);
  const eff = analyzeCacheAndEfficiency({
    inputTokens: 1000,
    cacheReadTokens: 4000,
    model: 'gemini-4-neon',
  });
  assert.equal(eff.derived.model_profile.id, 'gemini-4-neon');
  assert.equal(eff.derived.model_profile.tier, 'frontier-fast');
});

test('P1: adviseOrchestration enforces straggler cutoff, primary quotes, and model subagent cap', () => {
  const advice = adviseOrchestration({
    workstreams: ['a', 'b', 'c', 'd', 'e'],
    dependencies: 'low',
    file_ownership: 'independent',
    available_commands: ['/swarm'],
    surface: 'cli',
    tier: 'pro',
    model: 'gemini-4-carbon',
  });
  assert.equal(advice.recommended, '/swarm');
  assert.equal(advice.subagent_budget.max_parallel_workers, 2);
  assert.equal(advice.subagent_budget.max_tool_steps_per_worker, 12);
  assert.equal(advice.subagent_budget.straggler_cutoff_policy, 'drop_stalled_worker_and_synthesize_partial');
  assert.equal(advice.subagent_budget.require_primary_quotes, true);
});

test('P1: assessVisualQaReport grades Playwright contrast & error reports deterministically', () => {
  const passReport = {
    captures: [{ tag: 'qa_1610_p0_000', viewport: '1440x900' }],
    contrastAudits: [{ tag: 'qa_1610_p0_000', passed: true, regionCount: 5 }],
    pageErrors: [],
    allPassed: true,
  };
  const ok = assessVisualQaReport(passReport);
  assert.equal(ok.passed, true);
  assert.deepEqual(ok.viewports, ['1440x900']);

  const failReport = {
    captures: [{ tag: 'qa_1610_p0_000', viewport: '1440x900' }],
    contrastAudits: [{ tag: 'qa_1610_p0_000', passed: false, regionCount: 0 }],
    pageErrors: [{ tag: 'qa_1610_p0_000', errors: ['Broken image'] }],
    allPassed: false,
  };
  const bad = assessVisualQaReport(failReport);
  assert.equal(bad.passed, false);
  assert.ok(bad.problem_codes.includes('wcag-contrast-failed'));
  assert.ok(bad.problem_codes.includes('empty-text-regions'));
  assert.ok(bad.problem_codes.includes('page-runtime-or-asset-errors'));
});

test('P1: distillCodeSlice preserves signatures and compacts verbose function bodies', () => {
  const lines = [
    "import fs from 'node:fs';",
    'export function processItems(items) {',
    ...Array.from({ length: 80 }, (_, i) => `  const v${i} = items[${i}];`),
    '  return items.length;',
    '}',
  ];
  const res = distillCodeSlice(lines.join('\n'), { maxLines: 20 });
  assert.equal(res.distilled, true);
  assert.ok(res.distilled_lines <= 20);
  assert.match(res.content, /export function processItems/);
  assert.match(res.content, /body distilled/);
});

test('P2: MCP App dashboard HTML includes Loop Guard, Masked tool tokens, and Model tier profile', () => {
  const html = getMcpAppHtml({
    efficiency: {
      derived: {
        masked_tokens_saved: 12500,
        loop_guard: { loop_detected: false },
        model_profile: { id: 'gemini-4-hydrogen', tier: 'balanced-agentic' },
      },
    },
  });
  assert.match(html, /Masked tool tokens/);
  assert.match(html, /Loop guard/);
  assert.match(html, /Model tier profile/);
});

test('P3: generateManagedAgentManifest emits valid YAML and rejects unsafe wildcard allowlists', () => {
  const yaml = generateManagedAgentManifest({
    id: 'pilah-verifier',
    description: 'Verification sandbox agent',
    allowlistDomains: ['api.github.com', '*.npmjs.org'],
  });
  assert.match(yaml, /base_agent: antigravity-preview-09-2026/);
  assert.match(yaml, /- domain: "api\.github\.com"/);
  assert.throws(() =>
    generateManagedAgentManifest({
      id: 'bad-agent',
      description: 'Unsafe wildcard',
      allowlistDomains: ['*'],
    })
  );
});
