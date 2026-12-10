/**
 * PILAH Dashboard Presentation & Normalization Model (v1.5.0)
 * 
 * Pure, deterministic presentation transformer (zero external dependencies, zero LLM calls).
 * Transforms raw PILAH snapshots and runtime telemetry into human-first data structures
 * answering the 5 core user questions:
 *   1. Is PILAH working?
 *   2. What is PILAH doing right now?
 *   3. What information is PILAH preparing?
 *   4. Did anything go wrong or get skipped?
 *   5. Is PILAH actually helping?
 */

export const RUNTIME_STATUS_MAP = {
  Idle: {
    statusText: 'Standing by',
    badgeClass: 'ok',
    tone: 'good',
    explanation: 'PILAH is connected and ready to assist on your next prompt.',
    defaultActivity: 'Standing by — waiting for next user prompt'
  },
  Enabled: {
    statusText: 'Working normally',
    badgeClass: 'ok',
    tone: 'good',
    explanation: 'Operating normally with native-first optimization active.',
    defaultActivity: 'Connected and monitoring agent operations'
  },
  'Preparing Context': {
    statusText: 'Preparing information',
    badgeClass: 'busy',
    tone: 'info',
    explanation: 'Extracting targeted code slices and relevant guidelines for the model.',
    defaultActivity: 'Analyzing prompt and selecting project context'
  },
  Analyzing: {
    statusText: 'Analyzing impact',
    badgeClass: 'busy',
    tone: 'info',
    explanation: 'Traversing dependency blast radius across affected project files.',
    defaultActivity: 'Checking cross-file callers and test candidates'
  },
  Executing: {
    statusText: 'Observing execution',
    badgeClass: 'busy',
    tone: 'info',
    explanation: 'Antigravity agent is executing tools with local telemetry active.',
    defaultActivity: 'Recording tool operations and test evidence'
  },
  Verifying: {
    statusText: 'Verifying results',
    badgeClass: 'busy',
    tone: 'info',
    explanation: 'Verifying exit codes and test reports against current revision.',
    defaultActivity: 'Validating process exit status and acceptance criteria'
  },
  Completed: {
    statusText: 'Task completed',
    badgeClass: 'ok',
    tone: 'good',
    explanation: 'Previous task finished with verified evidence recorded.',
    defaultActivity: 'All steps completed successfully'
  },
  Error: {
    statusText: 'Needs attention',
    badgeClass: 'err',
    tone: 'danger',
    explanation: 'An operation encountered an error or was blocked.',
    defaultActivity: 'Operation error recorded — inspect details below'
  },
  Disabled: {
    statusText: 'Disabled',
    badgeClass: 'muted',
    tone: 'muted',
    explanation: 'PILAH is currently inactive.',
    defaultActivity: 'Optimization inactive'
  }
};

export const HOOK_HUMAN_DESCRIPTIONS = {
  SessionStart: {
    title: 'Initialized session policy',
    summary: 'Loaded lightweight native-first workflow instructions for this conversation',
    actor: 'PILAH'
  },
  PreInvocation: {
    title: 'Checked prompt and guides',
    summary: 'Analyzed user prompt, verified heartbeat, and checked for relevant specialized skills',
    actor: 'PILAH'
  },
  PreToolUse: {
    title: 'Prepared command execution',
    summary: 'Checked pre-command baseline and applied noise filters if enabled',
    actor: 'PILAH'
  },
  PostToolUse: {
    title: 'Recorded tool outcome',
    summary: 'Logged process exit code, verified test output, and updated file read tracking',
    actor: 'PILAH'
  },
  PostInvocation: {
    title: 'Completed turn heartbeat',
    summary: 'Saved turn status and recorded prompt cache posture',
    actor: 'PILAH'
  },
  Stop: {
    title: 'Completed task turn',
    summary: 'Updated live session status and preserved task checkpoint',
    actor: 'PILAH'
  }
};

/**
 * Normalizes high-level system status answering "Is PILAH working?" & "What is PILAH doing right now?"
 */
export function normalizeSystemStatus(snapshot = {}) {
  const rt = snapshot.runtime || {};
  const session = snapshot.session || {};
  const ws = snapshot.workspace || {};
  const mode = snapshot.mode || 'on-demand';
  const rawState = rt.state || (session.status === 'observed' ? 'Enabled' : 'Idle');
  
  let key = rawState;
  if (!RUNTIME_STATUS_MAP[key]) key = 'Idle';

  // Special conditions
  if (rt.error) {
    key = 'Error';
  } else if (ws.status === 'not_authorized') {
    return {
      statusText: 'Waiting for permission',
      badgeClass: 'busy',
      tone: 'warn',
      modeLabel: mode === 'always-on' ? 'Always-on' : 'On-demand',
      explanation: 'This workspace has not been authorized. Run "pilah allow <path>" or trust it in Antigravity.',
      currentActivity: 'Awaiting workspace authorization',
      isWorking: false,
      needsAttention: true,
      attentionReason: 'Workspace not authorized'
    };
  } else if (session.status === 'not_observed' && ws.source !== 'database_history') {
    return {
      statusText: 'Not connected',
      badgeClass: 'muted',
      tone: 'muted',
      modeLabel: mode === 'always-on' ? 'Always-on' : 'On-demand',
      explanation: 'No hook heartbeat observed yet. Activity will begin when Antigravity starts a conversation.',
      currentActivity: 'Standing by — no hook heartbeat yet',
      isWorking: false,
      needsAttention: false,
      attentionReason: null
    };
  }

  const base = RUNTIME_STATUS_MAP[key];
  const currentActivity = rt.activity || base.defaultActivity;
  const isWorking = key !== 'Error' && key !== 'Disabled';

  return {
    statusText: base.statusText,
    badgeClass: base.badgeClass,
    tone: base.tone,
    modeLabel: mode === 'always-on' ? 'Always-on' : 'On-demand',
    explanation: rt.error || base.explanation,
    currentActivity,
    isWorking,
    needsAttention: key === 'Error',
    attentionReason: rt.error || null
  };
}

/**
 * Normalizes Project Context answering "What information is PILAH preparing for Antigravity?"
 */
export function normalizeProjectContext(snapshot = {}) {
  const ws = snapshot.workspace || {};
  const catalog = snapshot.skillsCatalog || {};
  const skills = Array.isArray(catalog.discovered) ? catalog.discovered : [];
  const guidance = snapshot.skill_guidance || {};
  const graph = snapshot.graph || { counts: {} };
  const counts = graph.counts || {};
  const drift = snapshot.instructionDrift || null;
  const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks : [];
  const activeTask = tasks.find(t => t.status === 'in_progress') || tasks[0] || null;

  // 1. Rules & Instructions
  const instructionFiles = drift?.files || [];
  const hasInstructions = instructionFiles.length > 0;
  const instructionStatus = !hasInstructions
    ? { state: 'missing', label: 'No project instructions found', details: 'Consider adding AGENTS.md for custom project rules', count: 0 }
    : drift?.status === 'review_required'
    ? { state: 'warning', label: `${instructionFiles.length} instruction files (review suggested)`, details: drift.worktree_drift?.length ? 'Modified since git HEAD' : 'Conflicts or lengthy rules detected', count: instructionFiles.length }
    : { state: 'active', label: `${instructionFiles.length} project instruction file${instructionFiles.length > 1 ? 's' : ''} active`, details: 'Clean rules without conflicts', count: instructionFiles.length };

  // 2. Skills
  const recommendedSkills = Array.isArray(guidance.skills) ? guidance.skills : [];
  const skillCount = skills.length;
  const skillStatus = skillCount === 0
    ? { state: 'none', label: '0 skills discovered', details: 'No SKILL.md in workspace or user roots', count: 0, recommended: [] }
    : recommendedSkills.length > 0
    ? { state: 'recommended', label: `${recommendedSkills.length} skill${recommendedSkills.length > 1 ? 's' : ''} recommended`, details: `Suggested: ${recommendedSkills.join(', ')}`, count: skillCount, recommended: recommendedSkills }
    : { state: 'ready', label: `${skillCount} skill${skillCount > 1 ? 's' : ''} ready`, details: 'Discovered in catalog and available when needed', count: skillCount, recommended: [] };

  // 3. Relevant files & Codebase Index
  const indexedFiles = counts.files || 0;
  const fileStatus = indexedFiles > 0
    ? { state: 'indexed', label: `${indexedFiles} file${indexedFiles > 1 ? 's' : ''} indexed`, details: `${counts.nodes || 0} symbols & features indexed in workspace graph`, count: indexedFiles }
    : { state: 'unindexed', label: 'No workspace index', details: 'Call pilah_context(action="inspect") to index codebase', count: 0 };

  // 4. Important decisions / Memory
  const decisions = activeTask?.latest_checkpoint?.decisions || [];
  const decisionStatus = decisions.length > 0
    ? { state: 'active', label: `${decisions.length} recorded decision${decisions.length > 1 ? 's' : ''}`, details: decisions[0], count: decisions.length }
    : { state: 'none', label: 'No task decisions recorded', details: 'Decisions are noted during task checkpoints', count: 0 };

  // Sources breakdown table (Found -> Read -> Selected -> Used / Skipped / Failed)
  const sources = [];

  // Instructions source entries
  for (const f of instructionFiles) {
    sources.push({
      category: 'Instructions',
      name: f.path,
      state: 'Used',
      reason: 'Always-on project instructions loaded for context',
      lines: f.lines || null,
      grade: f.quality?.grade || 'A'
    });
  }

  // Recommended skills
  for (const name of recommendedSkills) {
    sources.push({
      category: 'Skill Guidance',
      name,
      state: 'Selected',
      reason: 'Matched prompt keywords during pre-invocation',
      lines: null,
      grade: null
    });
  }

  // Other skills
  const otherSkills = skills.filter(s => !recommendedSkills.includes(s.name));
  for (const s of otherSkills.slice(0, 10)) {
    sources.push({
      category: 'Skills Catalog',
      name: s.name,
      state: 'Skipped',
      reason: 'Not required for current step',
      lines: null,
      grade: null
    });
  }

  // Recent task context files if any
  const recentFiles = Array.isArray(snapshot.activity) ? snapshot.activity : [];
  for (const a of recentFiles.slice(0, 6)) {
    if (a.tool_name === 'read_file' || a.tool_name === 'pilah_context') {
      sources.push({
        category: 'Project File',
        name: a.action || 'Code slice',
        state: a.scan_reused_files > 0 ? 'Used' : 'Read',
        reason: a.scan_reused_files > 0 ? 'Reused from warm cache' : 'Targeted slice extracted',
        lines: null,
        grade: null
      });
    }
  }

  return {
    instructions: instructionStatus,
    skills: skillStatus,
    files: fileStatus,
    decisions: decisionStatus,
    sources
  };
}

/**
 * Normalizes performance & savings answering "Is PILAH actually helping?"
 */
export function normalizePerformance(snapshot = {}) {
  const eff = snapshot.efficiency || {};
  const measured = eff.measured || {};
  const derived = eff.derived || {};
  const activity = Array.isArray(snapshot.activity) ? snapshot.activity : [];

  const reads = activity.reduce((n, x) => n + (x.scan_read_files || 0), 0);
  const reused = activity.reduce((n, x) => n + (x.scan_reused_files || 0), 0);
  const repeatedReads = derived.repeated_reads || Math.max(0, reads - reused);

  const cumulativeHitRate = derived.cumulative_cache_hit_rate;
  const latestHitRate = derived.latest_turn_cache_hit_rate;
  const warmCacheActive = derived.warm_cache_active;
  const maskedTokensSaved = derived.masked_tokens_saved || 0;

  // Deduplicate reads avoided
  const duplicateReadsAvoided = reused;

  // Preparation time
  const recentDuration = activity.find(x => x.scan_duration_ms != null)?.scan_duration_ms ?? null;

  // Human-readable optimization summary
  const highlights = [];
  if (reused > 0) {
    highlights.push(`Prevented reading ${reused} file${reused > 1 ? 's' : ''} already in cache.`);
  }
  if (maskedTokensSaved > 0) {
    highlights.push(`Masked ${maskedTokensSaved.toLocaleString()} repetitive tool output tokens.`);
  }
  if (warmCacheActive) {
    highlights.push('Maintained warm prompt cache across turns.');
  }
  if (derived.worker_count === 0) {
    highlights.push('Kept execution native and direct without agent swarm tax.');
  }
  if (!highlights.length) {
    highlights.push('Kept execution native-first with zero background model tax.');
  }

  return {
    cacheHitRate: latestHitRate != null ? Math.round(latestHitRate * 100) : (cumulativeHitRate != null ? Math.round(cumulativeHitRate * 100) : null),
    cacheStatusText: warmCacheActive ? 'Warm — fast response' : 'Standard',
    duplicateReadsAvoided,
    repeatedReads,
    maskedTokensSaved,
    recentDurationMs: recentDuration,
    highlights,
    isEstimate: true,
    honestNotice: 'Token columns and savings are local payload estimates. Quota and cache metrics are only derived from official host outputs when available. PILAH never fabricates billing savings.'
  };
}

/**
 * Normalizes Activity Timeline into human-readable steps answering "What did PILAH do?"
 */
export function normalizeActivityTimeline(snapshot = {}) {
  const hookActivity = Array.isArray(snapshot.hook_activity) ? snapshot.hook_activity : [];
  const telemetry = Array.isArray(snapshot.activity) ? snapshot.activity : [];
  const events = [];

  for (const h of hookActivity) {
    const desc = HOOK_HUMAN_DESCRIPTIONS[h.event] || {
      title: h.event,
      summary: 'Lifecycle event observed',
      actor: 'PILAH'
    };
    events.push({
      timestamp: h.timestamp,
      title: desc.title,
      summary: h.tool_name ? `${desc.summary} (${h.tool_name})` : desc.summary,
      actor: desc.actor,
      outcome: h.outcome,
      category: h.event === 'PreInvocation' ? 'guidance' : h.event.includes('Tool') ? 'execution' : 'system',
      technical: {
        event: h.event,
        tool: h.tool_name,
        outcome: h.outcome
      }
    });
  }

  for (const t of telemetry) {
    events.push({
      timestamp: t.created_at,
      title: t.action ? `Context operation: ${t.action}` : `Tool: ${t.tool_name}`,
      summary: t.scan_duration_ms ? `Completed in ${t.scan_duration_ms} ms (${t.raw_scope_tokens || 0} scope tokens)` : `Tool call executed: ${t.tool_name}`,
      actor: t.tool_name.startsWith('pilah') ? 'PILAH' : 'Antigravity',
      outcome: 'completed',
      category: 'context',
      technical: {
        tool: t.tool_name,
        action: t.action,
        scope_tokens: t.raw_scope_tokens,
        response_tokens: t.response_tokens,
        duration_ms: t.scan_duration_ms
      }
    });
  }

  events.sort((a, b) => Date.parse(b.timestamp || 0) - Date.parse(a.timestamp || 0));

  return events.slice(0, 40);
}
