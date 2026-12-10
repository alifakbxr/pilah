import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSystemStatus,
  normalizeProjectContext,
  normalizePerformance,
  normalizeActivityTimeline
} from '../src/dashboard-model.mjs';
import { getMcpAppHtml } from '../src/mcp-app.mjs';

test('Scenario 1 (idle): Workspace authorized, no active task, standing by', () => {
  const status = normalizeSystemStatus({
    workspace: { status: 'authorized', name: 'my-app', registered: true },
    session: { status: 'observed' },
    runtime: { state: 'Idle' },
    mode: 'on-demand'
  });
  assert.equal(status.isWorking, true);
  assert.equal(status.needsAttention, false);
  assert.equal(status.badgeClass, 'ok');
  assert.equal(status.statusText, 'Standing by');
  assert.match(status.currentActivity, /Standing by/i);
});

test('Scenario 2 (preparing): Preparing context state', () => {
  const status = normalizeSystemStatus({
    workspace: { status: 'authorized', name: 'my-app' },
    session: { status: 'observed' },
    runtime: { state: 'Preparing Context' },
    mode: 'always-on'
  });
  assert.equal(status.isWorking, true);
  assert.equal(status.badgeClass, 'busy');
  assert.equal(status.statusText, 'Preparing information');
  assert.equal(status.modeLabel, 'Always-on');
});

test('Scenario 3 (waiting_antigravity): Waiting for model response / Executing', () => {
  const status = normalizeSystemStatus({
    workspace: { status: 'authorized', name: 'my-app' },
    session: { status: 'observed' },
    runtime: { state: 'Executing', activity: 'Waiting for Antigravity model response' }
  });
  assert.equal(status.isWorking, true);
  assert.equal(status.badgeClass, 'busy');
  assert.equal(status.statusText, 'Observing execution');
  assert.equal(status.currentActivity, 'Waiting for Antigravity model response');
});

test('Scenario 4 (waiting_permission): Workspace not authorized / waiting permission', () => {
  const status = normalizeSystemStatus({
    workspace: { status: 'not_authorized', name: 'untrusted-repo' },
    session: { status: 'not_observed' }
  });
  assert.equal(status.isWorking, false);
  assert.equal(status.needsAttention, true);
  assert.equal(status.statusText, 'Waiting for permission');
  assert.equal(status.badgeClass, 'busy');
  assert.equal(status.attentionReason, 'Workspace not authorized');
  assert.match(status.explanation, /pilah allow/i);
});

test('Scenario 5 (error_state): Operation error recorded', () => {
  const status = normalizeSystemStatus({
    workspace: { status: 'authorized', name: 'my-app' },
    session: { status: 'observed' },
    runtime: { state: 'Error', error: 'Database lock timeout while updating cache' }
  });
  assert.equal(status.isWorking, false);
  assert.equal(status.needsAttention, true);
  assert.equal(status.badgeClass, 'err');
  assert.equal(status.statusText, 'Needs attention');
  assert.equal(status.attentionReason, 'Database lock timeout while updating cache');
});

test('Scenario 6 (clean_workspace): Workspace indexed, 0 warnings', () => {
  const ctx = normalizeProjectContext({
    graph: { counts: { files: 48, nodes: 312 } },
    instructionDrift: {
      status: 'clean',
      files: [{ path: 'AGENTS.md', lines: 24, quality: { grade: 'A' } }],
      worktree_drift: []
    },
    skillsCatalog: { discovered: [{ name: 'git-workflow' }, { name: 'testing-patterns' }] },
    skill_guidance: { skills: ['git-workflow'] },
    tasks: [{ status: 'in_progress', latest_checkpoint: { decisions: ['Use ESM modules without external deps'] } }]
  });
  assert.equal(ctx.instructions.state, 'active');
  assert.equal(ctx.instructions.count, 1);
  assert.equal(ctx.files.state, 'indexed');
  assert.equal(ctx.files.count, 48);
  assert.equal(ctx.skills.state, 'recommended');
  assert.equal(ctx.decisions.state, 'active');
  assert.equal(ctx.decisions.count, 1);
});

test('Scenario 7 (workspace_with_issues): Drift detected and conflicting instructions', () => {
  const ctx = normalizeProjectContext({
    instructionDrift: {
      status: 'review_required',
      files: [{ path: 'AGENTS.md', lines: 180 }, { path: 'CLAUDE.md', lines: 140 }],
      worktree_drift: ['AGENTS.md']
    }
  });
  assert.equal(ctx.instructions.state, 'warning');
  assert.match(ctx.instructions.label, /review suggested/i);
  assert.match(ctx.instructions.details, /Modified since git HEAD/i);
});

test('Scenario 8 (missing_instructions): No instructions file found', () => {
  const ctx = normalizeProjectContext({
    instructionDrift: { status: 'missing', files: [] }
  });
  assert.equal(ctx.instructions.state, 'missing');
  assert.equal(ctx.instructions.count, 0);
  assert.match(ctx.instructions.details, /AGENTS\.md/);
});

test('Scenario 9 (skipped_sources): Found context sources marked skipped with clear human reasons', () => {
  const ctx = normalizeProjectContext({
    skillsCatalog: {
      discovered: [
        { name: 'git-workflow' },
        { name: 'docker-compose' },
        { name: 'k8s-hardening' }
      ]
    },
    skill_guidance: { skills: ['git-workflow'] },
    instructionDrift: { status: 'clean', files: [{ path: 'AGENTS.md', lines: 15 }] }
  });
  const selected = ctx.sources.filter(s => s.state === 'Selected');
  const skipped = ctx.sources.filter(s => s.state === 'Skipped');
  const used = ctx.sources.filter(s => s.state === 'Used');

  assert.equal(selected.length, 1);
  assert.equal(selected[0].name, 'git-workflow');
  assert.equal(used.length, 1);
  assert.equal(skipped.length, 2);
  assert.ok(skipped.every(s => s.reason === 'Not required for current step'));
});

test('Scenario 10 (multi_turn_history): 10+ turns in activity timeline', () => {
  const hookActivity = [];
  const baseTs = Date.now() - 600000;
  for (let i = 0; i < 15; i++) {
    hookActivity.push({
      timestamp: new Date(baseTs + i * 20000).toISOString(),
      event: i % 2 === 0 ? 'PreInvocation' : 'PostToolUse',
      tool_name: i % 2 === 0 ? null : 'read_file',
      outcome: 'ok'
    });
  }
  const timeline = normalizeActivityTimeline({ hook_activity: hookActivity, activity: [] });
  assert.equal(timeline.length, 15);
  assert.ok(timeline[0].title);
  assert.ok(timeline[0].summary);
  assert.ok(timeline[0].actor);
  assert.ok(Date.parse(timeline[0].timestamp) >= Date.parse(timeline[14].timestamp));
});

test('Scenario 11 (performance_active): Warm cache, hit rate, saved tokens', () => {
  const perf = normalizePerformance({
    efficiency: {
      derived: {
        cumulative_cache_hit_rate: 0.78,
        latest_turn_cache_hit_rate: 0.85,
        warm_cache_active: true,
        masked_tokens_saved: 3200,
        worker_count: 0
      }
    },
    activity: [
      { scan_read_files: 10, scan_reused_files: 6, scan_duration_ms: 42 }
    ]
  });
  assert.equal(perf.cacheHitRate, 85);
  assert.match(perf.cacheStatusText, /Warm/);
  assert.equal(perf.duplicateReadsAvoided, 6);
  assert.equal(perf.maskedTokensSaved, 3200);
  assert.equal(perf.recentDurationMs, 42);
  assert.ok(perf.highlights.some(h => h.includes('Prevented reading 6 files')));
  assert.ok(perf.highlights.some(h => h.includes('3,200')));
});

test('Scenario 12 (performance_unavailable): Provider metrics unavailable disclaimer', () => {
  const perf = normalizePerformance({});
  assert.equal(perf.cacheHitRate, null);
  assert.equal(perf.isEstimate, true);
  assert.match(perf.honestNotice, /never fabricates billing savings/i);
  assert.equal(perf.duplicateReadsAvoided, 0);
});

test('Scenario 13 (multiple_conversations): Conversation switcher populated in HTML', () => {
  const html = getMcpAppHtml({
    active_conversation_id: 'conv-alpha-111',
    conversations: [
      { conversation_id: 'conv-alpha-111', short_id: 'conv-alp', model: 'Gemini 2.5 Pro', user_turns: 4, active: true },
      { conversation_id: 'conv-beta-222', short_id: 'conv-bet', model: 'Gemini 2.5 Flash', user_turns: 2, active: false }
    ]
  });
  assert.ok(html.includes('id="conversation-picker"'));
  assert.ok(html.includes('conv-alpha-111'));
  assert.ok(html.includes('conv-beta-222'));
});

test('Scenario 14 (narrow_side_panel): 360px container responsiveness rules present', () => {
  const html = getMcpAppHtml({});
  assert.ok(html.includes('@media (max-width: 860px)'));
  assert.ok(html.includes('@media (max-width: 480px)'));
  assert.ok(html.includes('.summary-grid{grid-template-columns:1fr}'));
});

test('Scenario 15 (theme_parity): Light and dark theme CSS tokens', () => {
  const html = getMcpAppHtml({});
  assert.ok(html.includes('color-scheme: light dark'));
  assert.ok(html.includes('@media (prefers-color-scheme: dark)'));
  for (const token of ['--bg:', '--panel:', '--panel2:', '--line:', '--ink:', '--muted:', '--accent:', '--green:', '--amber:', '--red:', '--purple:']) {
    assert.ok(html.includes(token), `Missing theme token ${token}`);
  }
});
