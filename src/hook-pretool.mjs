import fs from 'node:fs';
import path from 'node:path';
import { dataDir, getCompactMode, getAutoFilterMode, requireAuthorizedWorkspace, safeFile, sha256, debugLog } from './security.mjs';
import { sanitizeConversationId } from './tokens.mjs';
import { writeJsonSecure } from './hook-session.mjs';
import { recordHookObservation } from './hook-ledger.mjs';
import { CANDIDATE_ARTIFACTS } from './verification.mjs';

export function hookArgs(payload) {
  const input = payload?.toolCall?.args || payload?.toolArgs || payload?.toolInput || payload?.arguments;
  return input && typeof input === 'object' && !Array.isArray(input) ? input : {};
}

export function isDirectTestCommand(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) return false;
  let cmd = value.trim();
  if (/[\r\n;|<>\x60]/.test(cmd) || /\$\s*\(|\$\{/.test(cmd) || /\s#/.test(cmd)) return false;
  if (cmd.includes('&&')) {
    const match = cmd.match(/^cd\s+[A-Za-z0-9./_~-]+\s*&&\s*(.+)$/i);
    if (!match || match[1].includes('&&')) return false;
    cmd = match[1].trim();
  }
  if (/[&]/.test(cmd)) return false;
  cmd = cmd.replace(/^(?:(?:[A-Za-z_][A-Za-z0-9_]*)=[A-Za-z0-9._:/=-]+\s+){0,8}/, '');
  cmd = cmd.replace(/^(?:npx|bunx|uv\s+run|poetry\s+run)\s+/i, '');
  const runner = /^(?:npm\s+(?:run\s+)?test(?:\b|:)|pnpm\s+(?:(?:run|exec)\s+)?(?:test|vitest|jest)(?:\b|:)|yarn\s+(?:(?:run)\s+)?(?:test|vitest|jest)(?:\b|:)|bun\s+(?:(?:run)\s+)?test\b|node\s+--test\b|python3?\s+-m\s+(?:pytest|unittest)\b|pytest\b|phpunit\b|pest\b|vitest\b|jest\b|mocha\b|cargo\s+test\b|go\s+test\b|dotnet\s+test\b|flutter\s+test\b|dart\s+test\b|swift\s+test\b|mvn\s+test\b|(?:\.\/)?gradlew\s+test\b|php\s+artisan\s+test\b)/i;
  return runner.test(cmd);
}

export function pendingTestFile(baseDir, payload) {
  const conv = sanitizeConversationId(payload?.conversationId), idx = payload?.stepIdx;
  if (!conv || !Number.isSafeInteger(idx) || idx < 0) return null;
  return path.join(baseDir, 'pending-tests', sha256(conv + ':' + idx).slice(0, 32) + '.json');
}

function reporterSnapshot(root, rel) {
  try {
    const file = safeFile(root, rel), st = fs.statSync(file);
    if (!st.isFile() || st.size > 1200000) return null;
    return { exists: true, hash: sha256(fs.readFileSync(file)) };
  } catch { return { exists: false }; }
}

export function recordPreTestRun(payload, baseDir) {
  const args = hookArgs(payload), cmd = args.CommandLine || args.commandLine || args.command;
  if (!isDirectTestCommand(cmd)) return;
  const file = pendingTestFile(baseDir, payload);
  if (!file) return;
  const candidates = [args.Cwd || args.cwd, payload?.cwd, ...(payload?.workspacePaths || [])].filter((v) => typeof v === 'string');
  let root = null;
  for (const candidate of candidates) { try { root = requireAuthorizedWorkspace(candidate); break; } catch {} }
  if (!root) return;
  const reports = {};
  const cmdPath = cmd.replaceAll('\\', '/');
  for (const rel of CANDIDATE_ARTIFACTS) {
    if (cmdPath.includes(rel) || cmdPath.includes(path.posix.basename(rel))) {
      reports[rel] = reporterSnapshot(root, rel);
    }
  }
  writeJsonSecure(file, {
    kind: 'native-test-preflight-v1',
    conversationId: sanitizeConversationId(payload.conversationId),
    stepIdx: payload.stepIdx,
    workspace: root,
    command_hash: sha256(cmd),
    started_at: Date.now(),
    reports,
  });
}

export function maybeBuildAutoFilterOverwrite(payload) {
  if (process.platform === 'win32' || !getAutoFilterMode() || !getCompactMode()) return null;
  const toolName = String(payload?.toolCall?.name || payload?.toolName || '').toLowerCase();
  if (toolName !== 'run_command') return null;
  const args = hookArgs(payload);
  const cmd = typeof args.CommandLine === 'string' ? args.CommandLine.trim() : '';
  if (!cmd || cmd.length > 600 || /[\r\n|;&<>\x60$]/.test(cmd) || cmd.includes('pilah.mjs')) return null;
  const noisy = /^(?:git\s+(?:status|diff|log)\b|npm\s+(?:run\s+)?(?:test|check)\b|node\s+--test\b|pytest\b|python3?\s+-m\s+pytest\b|go\s+test\b|cargo\s+(?:test|check)\b|(?:npx\s+)?(?:vitest|jest|tsc|eslint)\b|ruff\s+check\b)/i;
  if (!noisy.test(cmd)) return null;
  const cliPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'scripts', 'pilah.mjs');
  return { CommandLine: `(set -o pipefail; ${cmd} 2>&1 | node ${JSON.stringify(cliPath)} filter --kind auto --command ${JSON.stringify(cmd)} --tee)` };
}

export function handlePreToolUse(payload, { baseDir = dataDir() } = {}) {
  if (!payload || typeof payload !== 'object') return {};
  try { recordHookObservation(payload, { baseDir, event: 'PreToolUse' }); } catch (error) { debugLog('hook_ledger', error); }
  recordPreTestRun(payload, baseDir);
  const overwrite = maybeBuildAutoFilterOverwrite(payload);
  return overwrite ? { decision: 'allow', overwrite } : { decision: 'allow' };
}
