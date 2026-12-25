import fs from 'node:fs';
import path from 'node:path';
import { dataDir, getPilahMode, getHomeDir, requireAuthorizedWorkspace, debugLog, sha256 } from './security.mjs';
import { sanitizeConversationId, vettedTranscript } from './tokens.mjs';
import { recordHookObservation } from './hook-ledger.mjs';
import { writeRuntimeStatus, readRuntimeStatus } from './hook-status.mjs';
import { classifyTask, normalizeHookUserInput, buildActivationPolicy } from './task-classifier.mjs';
import { computeInlineHookImpact, formatInlineImpactMessage, formatInlineUserMarkdown } from './hook-impact.mjs';

export const ALWAYS_ON_POLICY = '[PILAH] Native first; 0 calls for simple edits/renames. Transitive/shared risk: 1 pilah_impact(workspace,changed) via call_mcp_tool (ServerName: pilah_pilah). High-risk: pilah_verify. Lazy tools; no ungrounded chains.';

export function writeJsonSecure(filePath, obj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = filePath + '.' + process.pid + '.' + globalThis.crypto.randomUUID() + '.tmp';
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0);
  let fd = null;
  try {
    fd = fs.openSync(temp, flags, 0o600);
    fs.writeFileSync(fd, JSON.stringify(obj, null, 2) + '\n');
    fs.closeSync(fd); fd = null;
    fs.renameSync(temp, filePath);
  } finally {
    if (fd !== null) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch {}
  }
}

export function safeLocalJson(file, maxBytes = 128 * 1024) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes) return null;
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (error) { debugLog('hook_metadata', error); return null; }
}

export function detectSideQuestionInfo(payload, transcriptPath) {
  let isSideQuestion = Boolean(payload?.isSideQuestion || payload?.sideQuestion);
  let parentConversationId = payload?.parentConversationId || null;
  let initialQuestion = null;
  const currentConvId = sanitizeConversationId(payload?.conversationId);

  const vetted = vettedTranscript(transcriptPath, currentConvId);
  if (vetted && fs.statSync(vetted.logFile).size <= 64 * 1024) {
    try {
      const stream = fs.readFileSync(vetted.logFile, 'utf8');
      if (stream.includes('<side_question>') || stream.includes('side question (/btw)')) {
        isSideQuestion = true;
      }
      if (!parentConversationId) {
        const matches = [...stream.matchAll(/brain\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/gi)];
        for (const m of matches) {
          if (m[1] && m[1] !== currentConvId) {
            parentConversationId = m[1];
            break;
          }
        }
      }
      const lines = stream.split('\n');
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const row = JSON.parse(line);
          if (row.type === 'USER_INPUT' && row.content) {
            const cleanText = row.content
              .replace(/<USER_REQUEST>|<\/USER_REQUEST>/g, '')
              .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, '')
              .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/g, '')
              .trim();
            if (cleanText) {
              initialQuestion = cleanText.slice(0, 1000);
              break;
            }
          }
        } catch {}
      }
    } catch {}
  }

  if (!isSideQuestion && currentConvId) {
    try {
      const metaCache = path.join(getHomeDir(), '.gemini', 'antigravity-cli', 'cache', 'conversation_metadata.json');
      const data = safeLocalJson(metaCache, 64 * 1024);
      if (data?.conversations?.[currentConvId]?.is_internal) isSideQuestion = true;
    } catch {}
  }

  return { isSideQuestion, parentConversationId, initialQuestion };
}

export function recordActiveSession(payload, baseDir) {
  const convId = sanitizeConversationId(payload?.conversationId);
  if (!convId) return;
  const sessionFile = path.join(baseDir, 'active-session.json');
  const existing = safeLocalJson(sessionFile) || {};
  const prev = existing.latest || {};
  const hookEvent = typeof payload?.hookEventName === 'string' ? payload.hookEventName : null;
  const hookObservation = {
    ...(hookEvent ? { lastHookEvent: hookEvent } : {}),
    ...(Number.isSafeInteger(payload?.invocationNum) ? { invocationNum: payload.invocationNum } : {}),
    ...(Number.isSafeInteger(payload?.initialNumSteps) ? { initialNumSteps: payload.initialNumSteps } : {})
  };
  const continuing = prev.conversationId === convId;
  const transcriptPath = vettedTranscript(payload?.transcriptPath, convId)?.logFile || (continuing ? prev.transcriptPath : null);
  const providedWorkspaces = Array.isArray(payload?.workspacePaths)
    ? payload.workspacePaths.filter(w => typeof w === 'string' && w.length <= 1024 && path.isAbsolute(w)).slice(0, 32)
    : [];
  const cwdFallback = (!providedWorkspaces.length && typeof payload?.cwd === 'string' && payload.cwd.length <= 1024 && path.isAbsolute(payload.cwd)) ? [payload.cwd] : [];
  const workspacePaths = providedWorkspaces.length ? providedWorkspaces : (cwdFallback.length ? cwdFallback : (continuing && Array.isArray(prev.workspacePaths) ? prev.workspacePaths : []));
  const providedCwd = typeof payload?.cwd === 'string' && payload.cwd.length <= 1024 && path.isAbsolute(payload.cwd) ? payload.cwd : null;
  const cwd = providedCwd || (continuing && typeof prev.cwd === 'string' ? prev.cwd : null);
  const prevWs = Array.isArray(prev.workspacePaths) ? prev.workspacePaths.join('|') : '';
  const nextWs = workspacePaths.join('|');
  if (prev.conversationId === convId && prev.transcriptPath === transcriptPath && prevWs === nextWs && prev.cwd === cwd) {
    const prevTs = Date.parse(prev.updatedAt || 0);
    const sameObservation = (prev.lastHookEvent || null) === (hookObservation.lastHookEvent || null) &&
      (prev.invocationNum ?? null) === (hookObservation.invocationNum ?? null) &&
      (prev.initialNumSteps ?? null) === (hookObservation.initialNumSteps ?? null);
    if (sameObservation && Number.isFinite(prevTs) && (Date.now() - prevTs) < 15000) {
      return;
    }
    const now = new Date().toISOString();
    const byWorkspace = { ...(existing.byWorkspace || {}) };
    for (const ws of workspacePaths) {
      if (byWorkspace[ws]?.conversationId === convId) byWorkspace[ws] = { ...byWorkspace[ws], updatedAt: now };
    }
    if (cwd && byWorkspace[cwd]?.conversationId === convId) byWorkspace[cwd] = { ...byWorkspace[cwd], updatedAt: now };
    writeJsonSecure(sessionFile, { ...existing, updatedAt: now, latest: { ...prev, ...hookObservation, updatedAt: now }, byWorkspace });
    return;
  }

  const sideQ = process.env.PILAH_TRACK_SIDE_QUESTIONS === '1'
    ? detectSideQuestionInfo(payload, transcriptPath)
    : { isSideQuestion: false, parentConversationId: null, initialQuestion: null };
  const now = new Date().toISOString();
  const entry = {
    conversationId: convId,
    transcriptPath,
    workspacePaths,
    cwd,
    modelName: typeof payload?.modelName === 'string' ? payload.modelName.slice(0, 100) : null,
    updatedAt: now,
    ...hookObservation,
    ...(sideQ.isSideQuestion ? {
      sideQuestion: {
        isSideQuestion: true,
        parentConversationId: sideQ.parentConversationId,
        question: sideQ.initialQuestion,
      }
    } : {}),
  };

  if (sideQ.isSideQuestion && convId) {
    import('./storage.mjs').then(({ Store }) => {
      try {
        const store = new Store(baseDir);
        try {
          let wsId = null;
          if (workspacePaths.length > 0) {
            try { wsId = store.register(requireAuthorizedWorkspace(workspacePaths[0])); } catch {}
          }
          if (wsId) store.recordSideQuestion({
            workspaceId: wsId,
            conversationId: convId,
            parentConversationId: sideQ.parentConversationId,
            question: sideQ.initialQuestion || 'Side Question',
            transcriptPath,
            status: 'active'
          });
        } finally {
          store.close();
        }
      } catch {}
    }).catch(() => {});
  }

  const byWorkspace = (existing.byWorkspace && typeof existing.byWorkspace === 'object') ? { ...existing.byWorkspace } : {};
  for (const ws of workspacePaths) {
    byWorkspace[ws] = { conversationId: convId, transcriptPath, updatedAt: now };
  }
  if (cwd && !byWorkspace[cwd]) {
    byWorkspace[cwd] = { conversationId: convId, transcriptPath, updatedAt: now };
  }

  const recent = Object.entries(byWorkspace).sort((a, b) => Date.parse(b[1]?.updatedAt || 0) - Date.parse(a[1]?.updatedAt || 0)).slice(0, 100);
  writeJsonSecure(sessionFile, { updatedAt: now, latest: entry, byWorkspace: Object.fromEntries(recent) });
}

export function handleSessionHookEvent(payload, { baseDir = dataDir() } = {}) {
  if (!payload || typeof payload !== 'object') return {};
  const event = payload.hookEventName || payload.hook_event_name || '';
  const convId = sanitizeConversationId(payload?.conversationId);
  const wsRoot = Array.isArray(payload?.workspacePaths) && payload.workspacePaths[0] ? payload.workspacePaths[0] : (payload?.cwd || null);

  try { recordHookObservation(payload, { baseDir, event }); } catch (error) { debugLog('hook_ledger', error); }

  if (event === 'SessionStart') {
    recordActiveSession(payload, baseDir);
    try {
      writeRuntimeStatus(baseDir, {
        state: 'Enabled',
        activity: 'Session initialized',
        conversationId: convId,
        workspaceRoot: wsRoot,
        source: 'hook:SessionStart'
      });
    } catch {}
    if (getPilahMode() !== 'always-on') return {};
    return { injectSteps: [{ systemMessage: { systemMessage: ALWAYS_ON_POLICY } }] };
  }

  if (event === 'PreInvocation') {
    const changedFiles = Array.isArray(payload?.changedFiles)
      ? [...new Set(payload.changedFiles.filter((f) => typeof f === 'string' && f.trim()).map((f) => f.replaceAll('\\', '/').trim()))].sort()
      : [];
    const invocationNum = Number.isInteger(payload?.invocationNum) ? payload.invocationNum : null;
    let classification = { complexity: 'UNKNOWN', category: 'unknown', recommended_pipeline: 'native_minimal', native_sufficient: false };
    let inputHash = null;
    let normalizedUserInput = '';
    let priorStatus = null;
    try {
      const input = normalizeHookUserInput(payload);
      if (input.status === 'present') {
        normalizedUserInput = input.text;
        inputHash = sha256(input.text).slice(0, 16);
      }
    } catch {}

    // Official Antigravity cadence gate: PreInvocation fires before EVERY model call
    // within a turn (invocationNum 0, 1, 2...). Follow-up calls with the same user input,
    // same workspace, fresh (non-stale) session status, and no newly supplied changedFiles
    // skip repeated classification, allowlist checks, SQLite queries, and status rewrites.
    if (invocationNum !== null && invocationNum > 0 && changedFiles.length === 0 && convId && inputHash) {
      priorStatus = readRuntimeStatus(baseDir, { conversationId: convId });
      const expectedWsName = typeof wsRoot === 'string' ? path.basename(wsRoot).slice(0, 80) : null;
      if (
        priorStatus &&
        !priorStatus.is_stale &&
        priorStatus.last_input_hash === inputHash &&
        priorStatus.workspace_name === expectedWsName
      ) {
        return {};
      }
    }

    recordActiveSession(payload, baseDir);
    try {
      if (normalizedUserInput) {
        classification = classifyTask({
          userInput: normalizedUserInput,
          changedFiles,
        });
      } else if (changedFiles.length > 0) {
        classification = classifyTask({ changedFiles });
      }
    } catch {}
    const candidatePolicy = buildActivationPolicy(classification, { mode: 'always-on', workspaceAuthorized: true });
    let workspaceAuthorized = false;
    let policy = candidatePolicy;
    let effectiveMessage = null;
    let effectiveAction = 'native_only';
    let inlineTag = 'none';
    let inlineImpactResult = null;

    if (candidatePolicy.injectMessage) {
      const mode = getPilahMode();
      if (mode === 'always-on' && wsRoot) {
        try { requireAuthorizedWorkspace(wsRoot); workspaceAuthorized = true; } catch {}
      }
      if (mode === 'always-on' && workspaceAuthorized) {
        if (!priorStatus && convId) priorStatus = readRuntimeStatus(baseDir, { conversationId: convId });
        policy = buildActivationPolicy(classification, { mode, workspaceAuthorized });
        effectiveMessage = policy.injectMessage;
        effectiveAction = policy.action;
        if (effectiveMessage) {
          const inlineImpact = computeInlineHookImpact({
            workspaceRoot: wsRoot,
            baseDir,
            changedFiles,
            userInput: normalizedUserInput,
          });
          inlineImpactResult = inlineImpact;
          if (inlineImpact.status === 'ok') {
            const inlineMsg = formatInlineImpactMessage(inlineImpact, {
              critical: classification.complexity === 'CRITICAL',
            });
            effectiveMessage = inlineMsg;
            effectiveAction = inlineMsg ? 'inline_impact' : 'inline_impact_leaf_suppressed';
            inlineTag = `${inlineImpact.status}:${inlineImpact.affectedTotal}:${inlineImpact.relatedTestsTotal}`;
          } else if (classification.complexity === 'CRITICAL') {
            effectiveMessage = '[PILAH:CRITICAL] High-risk task (unindexed/no-target): verify security/migration invariants natively or run 1 local `pilah brief` call.';
            effectiveAction = 'critical_cli_guard';
            inlineTag = `critical:${inlineImpact.status}`;
          } else {
            effectiveMessage = null;
            effectiveAction = `inline_only_suppressed:${inlineImpact.status}`;
            inlineTag = `suppressed:${inlineImpact.status}`;
          }
        }
      } else {
        policy = buildActivationPolicy(classification, { mode, workspaceAuthorized });
      }
    }

    const filesDigest = changedFiles.length > 0 ? sha256(changedFiles.join('\n')).slice(0, 16) : 'no-files';
    const evidenceHash = (inputHash || changedFiles.length > 0)
      ? sha256(`${inputHash || 'no-input'}|${policy.decision || ''}|${effectiveAction}|${inlineTag}|${filesDigest}`).slice(0, 16)
      : null;
    const shouldInject = Boolean(effectiveMessage && (!evidenceHash || priorStatus?.last_hint_hash !== evidenceHash));
    try {
      writeRuntimeStatus(baseDir, {
        state: 'Preparing Context',
        activity: shouldInject ? `Turn started (${effectiveAction})` : 'Turn started',
        complexity: classification.complexity,
        lastHintHash: shouldInject ? evidenceHash : (priorStatus?.last_hint_hash || null),
        lastInputHash: inputHash || (priorStatus?.last_input_hash || null),
        conversationId: convId,
        workspaceRoot: wsRoot,
        source: 'hook:PreInvocation'
      });
    } catch {}
    if (shouldInject) {
      const userMarkdown = formatInlineUserMarkdown(inlineImpactResult, {
        complexity: classification.complexity,
        critical: classification.complexity === 'CRITICAL',
      });
      return {
        injectSteps: [{
          systemMessage: {
            systemMessage: effectiveMessage,
            metadata: { user_markdown: userMarkdown },
          },
        }],
      };
    }
    return {};
  }

  if (event === 'PostInvocation') {
    recordActiveSession(payload, baseDir);
    try {
      const prior = convId ? readRuntimeStatus(baseDir, { conversationId: convId }) : null;
      writeRuntimeStatus(baseDir, {
        state: payload?.error ? 'Error' : 'Waiting',
        activity: payload?.error ? 'Model invocation failed' : 'Model turn finished; awaiting next action',
        complexity: prior?.complexity || null,
        lastHintHash: prior?.last_hint_hash || null,
        lastInputHash: prior?.last_input_hash || null,
        conversationId: convId,
        workspaceRoot: wsRoot,
        source: 'hook:PostInvocation',
        error: typeof payload?.error === 'string' ? payload.error : null
      });
    } catch {}
    return {};
  }

  if (event === 'Stop') {
    recordActiveSession(payload, baseDir);
    try {
      if (payload?.error || payload?.terminationReason === 'ERROR') {
        writeRuntimeStatus(baseDir, {
          state: 'Error',
          activity: typeof payload.error === 'string' ? payload.error : 'Execution loop error',
          conversationId: convId,
          workspaceRoot: wsRoot,
          source: 'hook:Stop',
          error: typeof payload.error === 'string' ? payload.error : 'Error'
        });
      } else if (payload?.fullyIdle) {
        writeRuntimeStatus(baseDir, {
          state: 'Completed',
          activity: 'Task completed',
          conversationId: convId,
          workspaceRoot: wsRoot,
          source: 'hook:Stop'
        });
      } else {
        writeRuntimeStatus(baseDir, {
          state: 'Idle',
          activity: 'Awaiting next turn',
          conversationId: convId,
          workspaceRoot: wsRoot,
          source: 'hook:Stop'
        });
      }
    } catch {}
    return {};
  }

  return {};
}
