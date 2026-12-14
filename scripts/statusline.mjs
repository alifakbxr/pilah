#!/usr/bin/env node
import fs from 'node:fs';
import { dataDir } from '../src/security.mjs';
import { readRuntimeStatus } from '../src/hook-status.mjs';

function renderStatusLine() {
  let cliInput = {};
  try {
    if (!process.stdin.isTTY) {
      const raw = fs.readFileSync(0, 'utf8').trim();
      if (raw) cliInput = JSON.parse(raw);
    }
  } catch {}

  const base = dataDir();
  const convId = cliInput.conversation_id || cliInput.conversationId || null;
  const runtime = readRuntimeStatus(base, { conversationId: convId }) || {
    state: 'Unknown',
    activity: 'No observed runtime activity'
  };

  const rawWidth = cliInput.terminal_width ?? cliInput.terminal?.width;
  const termWidth = Number.isInteger(rawWidth) ? rawWidth : 100;
  const state = runtime.state || 'Unknown';
  const activity = runtime.activity ? ` · ${runtime.activity}` : '';
  const dur = runtime.duration_ms != null ? ` (${runtime.duration_ms}ms)` : '';

  if (termWidth < 60) {
    return `[PILAH] ${state}`;
  }
  if (termWidth < 100 && activity.length > 30) {
    return `[PILAH] ⚡ ${state}${activity.slice(0, 30)}…${dur}`;
  }

  const icon =
    state === 'Idle' || state === 'Enabled' || state === 'Completed' || state === 'Waiting'
      ? '🟢'
      : state === 'Error' || state === 'Degraded'
        ? '🔴'
        : state === 'Unknown' || state === 'Disabled'
          ? '⚪'
          : '⚡';
  return `[PILAH] ${icon} ${state}${activity}${dur}`;
}

try {
  process.stdout.write(renderStatusLine() + '\n');
} catch {
  process.stdout.write('[PILAH] Unknown\n');
}
process.exit(0);
