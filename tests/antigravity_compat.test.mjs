import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handleHookEvent } from '../scripts/hook.mjs';
import { readHookObservations } from '../src/hook-ledger.mjs';

test('handleHookEvent handles Stop event and cwd fallback when workspacePaths is omitted', () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilah-stop-hook-'));
  const wsDir = path.join(baseDir, 'ws');
  fs.mkdirSync(wsDir, { recursive: true });
  try {
    const out = handleHookEvent({
      hookEventName: 'Stop',
      conversationId: 'conv-stop-1234',
      cwd: wsDir
    }, { baseDir });
    assert.deepEqual(out, {});

    const obs = readHookObservations(baseDir, { limit: 5 });
    assert.ok(obs.some(e => e.event === 'Stop' && e.outcome === 'stopped'));

    const session = JSON.parse(fs.readFileSync(path.join(baseDir, 'active-session.json'), 'utf8'));
    assert.deepEqual(session.latest.workspacePaths, [wsDir]);
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});
