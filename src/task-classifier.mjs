export const TASK_COMPLEXITY = new Set([
  'TRIVIAL',
  'SIMPLE',
  'MEDIUM',
  'COMPLEX',
  'CRITICAL',
  'UNKNOWN',
]);

const CRITICAL_RE = /\b(security|auth|authentication|authorization|credential|secret|token|migration|drop\s+table|truncate|schema\s+change|rls|permission|vulnerability|cve|exploit|production|deploy|rollback)\b/i;
const COMPLEX_RE = /\b(refactor|architect|architecture|cross-file|cross-module|multi-file|audit|benchmark|re-engineer|harness|pipeline|orchestrat|concurrency|race\s+condition|upgrade|backward\s+compat|transitive|blast\s+radius|dependency\s+graph|barrel\s+export|shared\s+(?:public\s+)?interface|public\s+(?:exported\s+)?api|external\s+callers?|test\s+impact|affected\s+tests|ambiguous|unrelated\s+matches|multiple\s+modules\s+define|name\s+collision)\b/i;
const NATIVE_SUFFICIENT_RE = /(?:\brename\b[^.!?\n]{0,120}\b(?:to|into|->|=>)\b|\b(?:find\s+and\s+replace|replace\s+all\s+occurrences|replace\s+exact\s+string|exact[- ]string\s+replace(?:ment)?)\b)/i;
const GRAPH_ESCALATION_RE = /\b(transitive|cascade|downstream|blast\s+radius|dependency\s+graph|indirect\s+consumers?|impact\s+analysis|which\s+tests|affected\s+tests|test\s+impact|ambiguous|unrelated\s+matches|multiple\s+modules\s+define|name\s+collision|shared\s+public\s+interface|public\s+(?:exported\s+)?api|external\s+callers?|architect|architecture|concurrency|race\s+condition|breaking\s+change|backward\s+compat)\b/i;
const DEBUG_RE = /\b(debug|bug|crash|stack\s*trace|exception|failing\s+test|root\s+cause|regression)\b/i;
const MEDIUM_RE = /\b(bug|fix|feature|implement|add|update|test|regression|endpoint|handler|component|hook|integrat|verify|debug)\b/i;
const DOCS_ONLY_RE = /\b(readme|changelog|docs?|documentation|markdown|comment|comments|docstring|jsdoc|license|contributing)\b|\.md\b/i;
const CODE_TARGET_RE = /\b(src\/|scripts\/|tests\/|endpoint|handler|component|hook|function|class|module|api|database|sql|test|bug|feature|implement)\b|\.(?:[cm]?js|tsx?|py|go|rs|php|java|rb|sql)\b/i;
const NON_CODING_RE = /^(?:(?:hi|hello|hey|thanks|thank\s+you|ok|okay|got\s+it|sounds\s+good|looks\s+good|great|good\s+(?:morning|afternoon|evening)|continue|proceed|approve|yes|no|sure)(?:[\s,!.-]+(?:continue|proceed|approve|thanks|thank\s+you|please))?[.!?,\s]*|what\s+time\s+is\s+it\b[^]{0,80})$/i;
const SIMPLE_RE = /\b(typo|rename|comment|format|lint|explain|locate|find|where\s+is|show|read|check)\b/i;

const MAX_CLASSIFIER_INPUT = 4000;

/**
 * Normalize the user-input field of an Antigravity lifecycle payload.
 * Documented field: `lastUserInput`. Legacy aliases `prompt` and `userInput`
 * are accepted only when the documented field is absent. Precedence is fixed
 * (lastUserInput > prompt > userInput) and an empty documented field is never
 * silently replaced by an alias. Returns text only for in-memory classification.
 */
export function normalizeHookUserInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { status: 'malformed', field: null, text: '' };
  }
  for (const field of ['lastUserInput', 'prompt', 'userInput']) {
    if (!Object.hasOwn(payload, field)) continue;
    const value = payload[field];
    if (value === null || value === undefined) return { status: 'missing', field, text: '' };
    if (typeof value !== 'string') return { status: 'malformed', field, text: '' };
    const text = value.trim().slice(0, MAX_CLASSIFIER_INPUT);
    return { status: text ? 'present' : 'empty', field, text };
  }
  return { status: 'missing', field: null, text: '' };
}

export function recommendedPipelineFor(complexity) {
  switch (complexity) {
    case 'TRIVIAL':
      return 'native_minimal';
    case 'SIMPLE':
      return 'local_fast';
    case 'MEDIUM':
      return 'context_and_verify';
    case 'COMPLEX':
      return 'impact_context_verify';
    case 'CRITICAL':
      return 'impact_context_independent_verify';
    default:
      return 'native_minimal';
  }
}

/**
 * Deterministic, cost-aware activation decision engine.
 * Balances expected graph-intelligence value against lazy-MCP discovery cost
 * (schema read + tool round-trip) so deterministic symbol renames, exact-string
 * replacements, and simple tasks stay native-first with zero extra turns.
 */
export function evaluateActivationDecision(classification, { mode = 'always-on', workspaceAuthorized = false } = {}) {
  const complexity = classification?.complexity || 'UNKNOWN';
  const pipeline = classification?.recommended_pipeline || recommendedPipelineFor(complexity);
  const signals = Array.isArray(classification?.signals) ? classification.signals : [];
  const nativeSufficient = Boolean(classification?.native_sufficient || signals.includes('native_sufficient'));

  if (mode !== 'always-on' || !workspaceAuthorized) {
    return {
      action: 'native_only',
      recommendation: 'NOT_NEEDED',
      expected_value: 'none',
      native_sufficient: true,
      pipeline,
      reason: mode !== 'always-on' ? 'Mode is not always-on.' : 'Workspace is not authorized (fail-closed).',
      injectMessage: null,
    };
  }
  if (complexity === 'CRITICAL') {
    return {
      action: 'suggest_impact_and_verify',
      recommendation: 'REQUIRED',
      expected_value: 'high',
      native_sufficient: false,
      pipeline,
      reason: 'High-risk or security-sensitive task requires impact analysis and persisted verification.',
      injectMessage: '[PILAH:CRITICAL] High-risk task: call pilah_impact(workspace,changed) and pilah_verify(operation="plan",persist_plan:true) via call_mcp_tool (ServerName: pilah_pilah).',
    };
  }
  if (nativeSufficient) {
    return {
      action: 'native_only',
      recommendation: 'NOT_NEEDED',
      expected_value: 'low',
      native_sufficient: true,
      pipeline,
      reason: 'Deterministic symbol rename or exact-string replacement is faster via native search/edit than lazy-MCP discovery.',
      injectMessage: null,
    };
  }
  if (complexity === 'COMPLEX') {
    return {
      action: 'suggest_impact',
      recommendation: 'RECOMMENDED',
      expected_value: 'high',
      native_sufficient: false,
      pipeline,
      reason: 'Non-trivial cross-file, barrel, transitive, or architectural dependency risk benefits from static graph impact.',
      injectMessage: '[PILAH:COMPLEX] Cross-file dependency risk: consider pilah_impact(workspace,changed) via call_mcp_tool (ServerName: pilah_pilah) when native search cannot prove transitive consumers/tests.',
    };
  }
  return {
    action: 'native_only',
    recommendation: 'NOT_NEEDED',
    expected_value: 'low',
    native_sufficient: true,
    pipeline,
    reason: 'Localized or routine task handled efficiently by native tools without MCP overhead.',
    injectMessage: null,
  };
}

/**
 * Deterministic task-aware activation policy consumed by PreInvocation.
 * Returns null injectMessage for TRIVIAL/SIMPLE/MEDIUM/UNKNOWN/native-sufficient
 * tasks or when mode !== 'always-on' or workspace is unauthorized.
 */
export function buildActivationPolicy(classification, { mode = 'always-on', workspaceAuthorized = false } = {}) {
  return evaluateActivationDecision(classification, { mode, workspaceAuthorized });
}

/**
 * Deterministic, local-only task complexity classifier.
 * Never reads transcripts, never stores raw prompts, and never invokes an LLM.
 */
export function classifyTask({
  userInput = '',
  changedFiles = [],
  graphMetrics = null,
  taskState = null,
  workspaceAuthorized = null,
} = {}) {
  const text = typeof userInput === 'string' ? userInput.trim() : '';
  const files = Array.isArray(changedFiles) ? changedFiles.filter((f) => typeof f === 'string' && f.trim()) : [];
  const blastRadius = Number.isFinite(graphMetrics?.blastRadius) ? graphMetrics.blastRadius : 0;
  const hasBreakingChanges = Boolean(taskState?.hasBreakingChanges);
  const hasFailedVerification = Boolean(taskState?.hasFailedVerification);

  const signals = [];
  if (files.length > 0) signals.push(`changed_files:${files.length}`);
  if (blastRadius > 0) signals.push(`blast_radius:${blastRadius}`);
  if (hasBreakingChanges) signals.push('breaking_change');
  if (hasFailedVerification) signals.push('failed_verification');
  if (workspaceAuthorized === false) signals.push('workspace_unauthorized');

  if (!text && files.length === 0 && blastRadius === 0 && !hasBreakingChanges && !hasFailedVerification) {
    return {
      complexity: 'UNKNOWN',
      category: 'unknown',
      confidence: 0,
      signals,
      recommended_pipeline: recommendedPipelineFor('UNKNOWN'),
      reason: 'Insufficient local signals to classify task complexity.',
    };
  }

  let complexity = 'SIMPLE';
  let category = 'coding';
  let confidence = 0.65;
  let reason = 'Single-scope or localized change.';
  const docsOnlyFiles = files.length > 0 && files.every((f) => /\.(?:md|txt|rst)$/i.test(f));

  const isNativeSufficient = NATIVE_SUFFICIENT_RE.test(text) && !GRAPH_ESCALATION_RE.test(text) && !CRITICAL_RE.test(text) && files.length < 4 && blastRadius < 6 && !hasBreakingChanges && !hasFailedVerification;
  if (isNativeSufficient) signals.push('native_sufficient');

  if (files.length === 0 && blastRadius === 0 && !hasBreakingChanges && !hasFailedVerification && NON_CODING_RE.test(text)) {
    complexity = 'TRIVIAL';
    category = 'non_coding';
    confidence = 0.9;
    signals.push('keyword:non_coding');
    reason = 'Conversational or non-coding turn requiring no repository work.';
  } else if (CRITICAL_RE.test(text) || hasBreakingChanges || blastRadius >= 15 || files.length >= 12) {
    complexity = 'CRITICAL';
    category = 'security';
    confidence = 0.9;
    if (CRITICAL_RE.test(text)) signals.push('keyword:critical');
    reason = 'High-risk domain, large blast radius, or schema/security impact.';
  } else if (isNativeSufficient) {
    complexity = 'MEDIUM';
    category = 'refactoring';
    confidence = 0.85;
    reason = 'Deterministic symbol rename or exact-string replacement; native search/edit is sufficient.';
  } else if (COMPLEX_RE.test(text) || blastRadius >= 6 || files.length >= 4 || hasFailedVerification) {
    complexity = 'COMPLEX';
    category = /\brefactor/i.test(text) ? 'refactoring' : (DEBUG_RE.test(text) ? 'debugging' : 'coding');
    confidence = 0.85;
    if (COMPLEX_RE.test(text)) signals.push('keyword:complex');
    reason = 'Multi-file or cross-module scope requiring impact and verification.';
  } else if (DOCS_ONLY_RE.test(text) && !CODE_TARGET_RE.test(text) && (files.length === 0 || docsOnlyFiles) && blastRadius === 0) {
    complexity = files.length === 0 && text.length <= 140 && /\b(explain|show|read|check|find|where\s+is)\b/i.test(text) ? 'TRIVIAL' : 'SIMPLE';
    category = 'documentation';
    confidence = 0.85;
    signals.push('keyword:documentation');
    reason = 'Documentation-only task requiring no expensive code graph or test suite runs.';
  } else if (MEDIUM_RE.test(text) || files.length >= 2 || blastRadius >= 2) {
    complexity = 'MEDIUM';
    category = DEBUG_RE.test(text) ? 'debugging' : 'coding';
    confidence = 0.8;
    if (MEDIUM_RE.test(text)) signals.push('keyword:medium');
    reason = 'Feature, bugfix, or multi-file change benefiting from context + verification.';
  } else if (files.length === 0 && text.length > 0 && text.length <= 140 && SIMPLE_RE.test(text)) {
    complexity = 'TRIVIAL';
    category = 'non_coding';
    confidence = 0.8;
    signals.push('keyword:trivial');
    reason = 'Read-only lookup or trivial question with no file modifications.';
  } else if (files.length === 1 || (text.length > 0 && SIMPLE_RE.test(text))) {
    complexity = 'SIMPLE';
    category = docsOnlyFiles ? 'documentation' : 'coding';
    confidence = 0.75;
    if (SIMPLE_RE.test(text)) signals.push('keyword:simple');
    reason = 'Single-file or low-blast-radius task.';
  }

  return {
    complexity,
    category,
    confidence,
    native_sufficient: isNativeSufficient,
    signals,
    recommended_pipeline: recommendedPipelineFor(complexity),
    reason,
  };
}
