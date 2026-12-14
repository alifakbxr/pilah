import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  parseAgyUsageJson,
  computeQuotaEfficiency,
  recordQuotaSnapshot,
  summarizeQuotaByAccountAndGroup
} from '../src/quota-telemetry.mjs';

test('parseAgyUsageJson extracts high-precision weekly and 5h fractions', () => {
  const sample = {
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Gemini Models',
            description: 'Models within this group: Gemini 4 Hydrogen',
            buckets: [
              { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.702512, reset_time: '2026-12-21T03:04:14Z' },
              { id: 'gemini-5h', window: '5h', remaining_fraction: 0.95, reset_time: '2026-12-14T18:00:00Z' }
            ]
          }
        ]
      }
    }
  };
  const parsed = parseAgyUsageJson(sample);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].group, 'Gemini Models');
  assert.equal(parsed[0].weekly_remaining_pct, 70.2512);
  assert.equal(parsed[0].five_hour_remaining_pct, 95);
});

test('computeQuotaEfficiency computes all formulas and marks missing deltas UNKNOWN', () => {
  const eff = computeQuotaEfficiency({
    weeklyBefore: 80,
    weeklyAfter: 76,
    fiveHourBefore: null,
    fiveHourAfter: null,
    acceptedTasks: 2,
    uncachedInputTokens: 10000,
    cacheReadTokens: 90000,
    repeatedToolEvents: 2,
    totalToolEvents: 10,
    startingContextTokens: 20000,
    endingContextTokens: 60000
  });
  assert.equal(eff.weekly_quota_delta, 4);
  assert.equal(eff.five_hour_quota_delta, 'UNKNOWN');
  assert.equal(eff.accepted_task_efficiency, 0.5);
  assert.equal(eff.quota_per_accepted_task, 2);
  assert.equal(eff.cache_hit_ratio, 0.9);
  assert.equal(eff.tool_rework_ratio, 0.2);
  assert.equal(eff.context_growth_ratio, 3);
});

test('recordQuotaSnapshot & summarizeQuotaByAccountAndGroup isolate Pro vs Free pools with 0o600 permissions', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-quota-tel-'));
  try {
    recordQuotaSnapshot(tmp, { accountLabel: 'pro-account', planTier: 'pro', model: 'gemini-4-neon', weeklyRemainingPct: 90, fiveHourRemainingPct: 100, acceptedTasks: 0 });
    recordQuotaSnapshot(tmp, { accountLabel: 'pro-account', planTier: 'pro', model: 'gemini-4-neon', weeklyRemainingPct: 88, fiveHourRemainingPct: 92, acceptedTasks: 4 });
    recordQuotaSnapshot(tmp, { accountLabel: 'free-account', planTier: 'free', model: 'gemini-4-hydrogen', weeklyRemainingPct: 72, acceptedTasks: 1 });

    const file = path.join(tmp, 'quota-telemetry.json');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes('pro-account'));
    assert.ok(!raw.includes('free-account'));

    const summary = summarizeQuotaByAccountAndGroup(tmp);
    assert.equal(summary.total_snapshots, 3);
    assert.equal(summary.pools.length, 2);
    const proPool = summary.pools.find(p => p.plan_tier === 'pro');
    const freePool = summary.pools.find(p => p.plan_tier === 'free');
    assert.equal(proPool.metrics.weekly_quota_delta, 2);
    assert.equal(proPool.metrics.five_hour_quota_delta, 8);
    assert.equal(proPool.metrics.quota_per_accepted_task, 0.5);
    assert.equal(freePool.metrics.five_hour_quota_delta, 'UNKNOWN');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('pilah quota CLI records manual snapshots and prints summary report', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-quota-cli-'));
  try {
    const env = { ...process.env, HOME: tmp, USERPROFILE: tmp, PILAH_DATA_DIR: path.join(tmp, 'data') };
    const snap = spawnSync(process.execPath, ['scripts/pilah.mjs', 'quota', 'snapshot', '--tier', 'free', '--weekly', '70.25', '--accepted-tasks', '1'], { env, encoding: 'utf8' });
    assert.equal(snap.status, 0, snap.stderr);
    const rep = spawnSync(process.execPath, ['scripts/pilah.mjs', 'quota', 'report'], { env, encoding: 'utf8' });
    assert.equal(rep.status, 0, rep.stderr);
    const parsed = JSON.parse(rep.stdout);
    assert.equal(parsed.total_snapshots, 1);
    assert.equal(parsed.pools[0].latest_weekly_remaining_pct, 70.25);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
