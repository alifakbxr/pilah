#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, getArtifactAutoSnapshotMode, requireAuthorizedWorkspace, debugLog } from '../src/security.mjs';
import { sanitizeConversationId } from '../src/tokens.mjs';
import { Store } from '../src/storage.mjs';
import { observeTaskToolEvent } from '../src/task-activity.mjs';
import { recordHookObservation } from '../src/hook-ledger.mjs';
import { recordObservedSkillUse } from '../src/skill-usage.mjs';

function handleFileHook(payload, baseDir) {
  if (!payload || typeof payload !== 'object') return {};
  const event = payload.hookEventName || payload.hook_event_name || 'PostToolUse';
  try { recordHookObservation(payload, { baseDir, event }); } catch (error) { debugLog('hook_ledger', error); }

  const toolName = payload?.toolCall?.name || payload?.toolName || '';
  if (toolName === 'read_file' || toolName === 'view_file') {
    try { recordObservedSkillUse(payload, baseDir); } catch (error) { debugLog('skill_usage', error); }
  }
  const args = payload?.toolCall?.args || payload?.toolArgs || payload?.toolInput || payload?.arguments || {};
  const workspaces = Array.isArray(payload?.workspacePaths) ? payload.workspacePaths : [];
  const candidates = [args?.Cwd || args?.cwd, payload?.cwd, ...workspaces].filter(p => typeof p === 'string');
  let root = null;
  for (const candidate of candidates) {
    try { root = requireAuthorizedWorkspace(candidate); break; } catch {}
  }
  if (!root) return {};
  const dbPath = path.join(baseDir, 'pilah.sqlite');
  if (!fs.existsSync(dbPath) && !getArtifactAutoSnapshotMode()) return {};

  try {
    const store = new Store(baseDir);
    try {
      const wsId = store.register(root);
      observeTaskToolEvent(store, wsId, root, payload);
      if (getArtifactAutoSnapshotMode() && !payload?.error &&
          ['write_to_file', 'replace_file_content', 'multi_replace_file_content', 'write_file', 'edit_file'].includes(toolName)) {
        const filePath = args?.TargetFile || args?.Path || args?.path;
        const convId = sanitizeConversationId(payload?.conversationId);
        if (convId && typeof filePath === 'string' && filePath.endsWith('.md') &&
            filePath.replaceAll('\\', '/').includes('/brain/' + convId + '/')) {
          store.snapshotArtifact({ workspaceId: wsId, workspaceRoot: root, conversationId: convId, artifactPath: filePath });
        }
      }
    } finally {
      store.close();
    }
  } catch (error) { debugLog('file_hook', error); }
  return {};
}

try {
  const chunks = [], buffer = Buffer.alloc(16384);
  let bytes = 0;
  for (;;) {
    const n = fs.readSync(0, buffer, 0, buffer.length, null);
    if (!n) break;
    bytes += n;
    if (bytes > 256 * 1024) throw Error('Hook payload exceeds safe limit');
    chunks.push(Buffer.from(buffer.subarray(0, n)));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  const payload = raw.trim() ? JSON.parse(raw) : {};
  process.stdout.write(JSON.stringify(handleFileHook(payload, dataDir())) + '\n');
} catch {
  process.stdout.write('{}\n');
}
process.exit(0);
