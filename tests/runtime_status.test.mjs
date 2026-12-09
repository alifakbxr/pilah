import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {readRuntimeStatus, writeRuntimeStatus, RUNTIME_STATES} from '../src/hook-status.mjs';

test('runtime status: covers all 9 states with roundtrip persistence', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-runtime-status-'));
  const data = path.join(root, 'data');
  try {
    for (const state of RUNTIME_STATES) {
      const written = writeRuntimeStatus(data, {
        state,
        activity: `Testing ${state}`,
        durationMs: 42,
        conversationId: 'conv-test-123',
        workspaceRoot: '/projects/my-app',
      });
      assert.equal(written.state, state);
      assert.equal(written.activity, `Testing ${state}`);
      assert.equal(written.duration_ms, 42);

      const read = readRuntimeStatus(data);
      assert.ok(read);
      assert.equal(read.state, state);
      assert.equal(read.activity, `Testing ${state}`);
      assert.equal(read.duration_ms, 42);
    }
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('runtime status: enforces privacy, safe permissions, and bounded size', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-runtime-privacy-'));
  const data = path.join(root, 'data');
  try {
    writeRuntimeStatus(data, {
      state: 'Analyzing',
      activity: 'Impact evaluation',
      durationMs: 150,
      conversationId: 'sensitive-conversation-token',
      workspaceRoot: '/home/user/secret-repo',
    });

    const file = path.join(data, 'pilah-runtime-status.json');
    assert.ok(fs.existsSync(file));
    const raw = fs.readFileSync(file, 'utf8');

    // Never leak raw conversation ID or raw full host user path in plaintext
    assert.ok(!raw.includes('sensitive-conversation-token'));
    assert.ok(!raw.includes('/home/user/secret-repo'));
    // Only basename should be preserved
    assert.ok(raw.includes('secret-repo'));

    // Check file size is bounded
    const stat = fs.statSync(file);
    assert.ok(stat.size < 8192);

    if (process.platform !== 'win32') {
      assert.equal(stat.mode & 0o777, 0o600);
    }
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('runtime status: auto-demotes stale executing state (>5m) to Idle', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-runtime-stale-'));
  const data = path.join(root, 'data');
  try {
    // Write an executing state with a timestamp from 10 minutes ago
    const staleTime = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    writeRuntimeStatus(data, {
      state: 'Executing',
      activity: 'Long running task',
    });

    // Manually modify updated_at to simulate a crashed / interrupted process
    const file = path.join(data, 'pilah-runtime-status.json');
    const content = JSON.parse(fs.readFileSync(file, 'utf8'));
    content.updated_at = staleTime;
    fs.writeFileSync(file, JSON.stringify(content));

    const read = readRuntimeStatus(data);
    assert.ok(read);
    // Should be automatically demoted to Idle to avoid stale UI indicators
    assert.equal(read.state, 'Idle');
    assert.equal(read.activity, 'Idle');
    assert.equal(read.is_stale, true);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('runtime statusline: renders formatted CLI indicators across widths', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-statusline-'));
  const data = path.join(root, 'data');
  const env = {...process.env, PILAH_DATA_DIR: data};
  const script = fileURLToPath(new URL('../scripts/statusline.mjs', import.meta.url));

  try {
    writeRuntimeStatus(data, {
      state: 'Analyzing',
      activity: 'Scanning impact',
      durationMs: 125,
    });

    // Narrow terminal width (< 60)
    const narrowOutput = execFileSync(process.execPath, [script], {
      input: JSON.stringify({terminal_width: 50}),
      env,
      encoding: 'utf8',
    }).trim();
    assert.equal(narrowOutput, '[PILAH] Analyzing');

    // Wide terminal width (>= 100)
    const wideOutput = execFileSync(process.execPath, [script], {
      input: JSON.stringify({terminal_width: 120}),
      env,
      encoding: 'utf8',
    }).trim();
    assert.ok(wideOutput.startsWith('[PILAH] ⚡ Analyzing · Scanning impact (125ms)'));

    // Idle state rendering
    writeRuntimeStatus(data, {
      state: 'Idle',
      activity: '',
    });
    const idleOutput = execFileSync(process.execPath, [script], {
      input: JSON.stringify({terminal_width: 100}),
      env,
      encoding: 'utf8',
    }).trim();
    assert.ok(idleOutput.includes('🟢 Idle'));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});
