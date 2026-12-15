export const TASK_COMPLEXITY = new Set([
  'TRIVIAL',
  'SIMPLE',
  'MEDIUM',
  'COMPLEX',
  'CRITICAL',
  'UNKNOWN',
]);

export const ACTIVATION_DECISIONS = new Set([
  'NATIVE_FIRST',
  'IMPACT_RECOMMENDED',
  'IMPACT_REQUIRED',
  'VERIFY_REQUIRED',
]);

export const VERIFICATION_STATES = new Set([
  'not_verified',
  'pending',
  'failed',
  'passed',
  'incomplete',
]);

const SECURITY_TOKENS = new Set([
  'security', 'auth', 'authn', 'authz', 'authentication', 'authorization',
  'credential', 'credentials', 'secret', 'secrets', 'token', 'tokens',
  'jwt', 'oauth', 'oidc', 'saml', 'csrf', 'xsrf', 'xss', 'sqli', 'ssrf',
  'rbac', 'abac', 'acl', 'rls', 'permission', 'permissions', 'privilege',
  'privileges', 'password', 'passwords', 'passwd', 'hmac', 'kms', 'tls',
  'ssl', 'crypto', 'cryptography', 'encrypt', 'encryption', 'decrypt',
  'signing', 'signature', 'session', 'sessions', 'cookie', 'cookies',
  'pii', 'vulnerability', 'cve', 'exploit', 'tenant', 'tenants', 'guard',
  'guards', 'firewall', 'sanitizer', 'sanitize', 'production', 'deploy',
  'rollback',
]);

const MIGRATION_TOKENS = new Set([
  'migration', 'migrations', 'schema', 'truncate',
]);

const SECURITY_PHRASE_RE = /\b(access\s+control|who\s+can\s+access|restrict\s+access|tenant\s+records?|signing\s+key|key\s+rotation|password\s+hash(?:ing)?|drop\s+table|schema\s+change|api\s+key|sensitive\s+config(?:uration)?)\b/i;

const SHARED_CONTRACT_RE = /\b(shared\s+(?:(?:public|internal|core|common|module)\s+)?(?:\w+\s+)?interface|public\s+(?:exported\s+)?(?:api|function|method|contract|symbol|class)|external\s+(?:callers?|modules?|consumers?)|multiple\s+packages|cross-package|cross-workspace|workspace\s+packages?|monorepo|package\.json\s+exports|public\s+contract|(?:function|method|type|api)\s+signature)\b/i;
const BARREL_RE = /\b(barrel\s+export|re-?exports?|barrel\s+file|path\s+alias(?:es)?|tsconfig\s+paths|dynamic\s+imports?)\b/i;
const BEHAVIOR_CHANGE_RE = /\b(changing\s+(?:its\s+)?(?:return\s+)?behavior|return\s+behavior|return\s+type|breaking\s+change|backward\s+compat)\b/i;
const TRANSITIVE_GRAPH_RE = /\b(transitive|cascade|downstream|blast\s+radius|dependency\s+graph|indirect\s+consumers?|impact\s+analysis|which\s+tests|affected\s+tests|test\s+impact)\b/i;
const AMBIGUITY_RE = /\b(ambiguous|unrelated\s+matches|multiple\s+modules\s+define|name\s+collision|shadowed\s+symbol)\b/i;
const ARCHITECTURE_RE = /\b(architect|architecture|pipeline|harness|orchestrat|concurrency|race\s+condition)\b/i;
const READ_ONLY_QUESTION_RE = /^(?:explain|describe|what\s+(?:is|are|does|do)|how\s+(?:does|do|is|are)|where\s+(?:is|are)|show\s+me|summarize|list\s+all)\b/i;
const MUTATION_INTENT_RE = /\b(fix|change|edit|modify|update|refactor|add|remove|delete|implement|disable|bypass|migrate|drop|replace|rename|patch|create|write|build|harden|rotate|revoke|upgrade|split|move|enforce|audit|restrict|tighten|loosen|relax|weaken|allow|deny|block|enable|sanitize|encrypt|decrypt|sign|deploy|rollback|truncate|alter|rewrite|convert|extract|inline|deprecate|switch|re-?export|expose|protect|secure|validate|make|set|ensure)\b/i;

const COMPLEX_RE = /\b(refactor|architect|architecture|cross-file|cross-module|multi-file|audit|benchmark|re-engineer|harness|pipeline|orchestrat|concurrency|race\s+condition|upgrade|backward\s+compat|transitive|blast\s+radius|dependency\s+graph|barrel\s+export|shared\s+(?:public\s+)?interface|public\s+(?:exported\s+)?(?:api|function|method|contract)|external\s+(?:callers?|modules?)|multiple\s+packages|test\s+impact|affected\s+tests|ambiguous|unrelated\s+matches|multiple\s+modules\s+define|name\s+collision)\b/i;
const RENAME_INTENT_RE = /\brename\b[^.!?\n]{0,120}\b(?:to|into|->|=>)\b/i;
const EXACT_REPLACE_INTENT_RE = /\b(?:find\s+and\s+replace|replace\s+all\s+occurrences|replace\s+exact\s+string|exact[- ]string\s+replace(?:ment)?)\b/i;
const DEBUG_RE = /\b(debug|bug|crash|stack\s*trace|exception|failing\s+test|root\s+cause|regression)\b/i;
const MEDIUM_RE = /\b(bug|fix|feature|implement|add|update|test|regression|endpoint|handler|component|hook|integrat|verify|debug)\b/i;
const DOCS_ONLY_RE = /\b(readme|changelog|docs?|documentation|markdown|comment|comments|docstring|jsdoc|license|contributing)\b|\.md\b/i;
const CODE_TARGET_RE = /\b(src\/|scripts\/|tests\/|endpoint|handler|component|hook|function|class|module|api|database|sql|test|bug|feature|implement)\b|\.(?:[cm]?js|tsx?|py|go|rs|php|java|rb|sql)\b/i;
const NON_CODING_RE = /^(?:(?:hi|hello|hey|thanks|thank\s+you|ok|okay|got\s+it|sounds\s+good|looks\s+good|great|good\s+(?:morning|afternoon|evening)|continue|proceed|approve|yes|no|sure)(?:[\s,!.-]+(?:continue|proceed|approve|thanks|thank\s+you|please))?[.!?,\s]*|what\s+time\s+is\s+it\b[^]{0,80})$/i;
const SIMPLE_RE = /\b(typo|rename|comment|format|lint|explain|locate|find|where\s+is|show|read|check)\b/i;

const MAX_CLASSIFIER_INPUT = 4000;

/**
 * Splits camelCase, PascalCase, snake_case, kebab-case, and path segments into
 * normalized lowercase tokens so security and contract identifiers are detected
 * regardless of naming convention.
 */
export function tokenizeEngineeringText(text) {
  if (typeof text !== 'string' || !text) return [];
  const split = text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .trim();
  return split ? split.split(/\s+/) : [];
}

const CODE_SIGNATURE_PREV_TOKENS = new Set(['function', 'method', 'type', 'api', 'callback', 'call', 'constructor', 'interface']);

function detectSecuritySignals(text, files = []) {
  const found = new Set();
  const tokens = tokenizeEngineeringText(text);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'signature' && i > 0 && CODE_SIGNATURE_PREV_TOKENS.has(tokens[i - 1])) continue;
    if (SECURITY_TOKENS.has(tok)) found.add(`security:${tok}`);
    if (MIGRATION_TOKENS.has(tok)) found.add(`migration:${tok}`);
  }
  const phraseMatch = SECURITY_PHRASE_RE.exec(text);
  if (phraseMatch) found.add(`security_phrase:${phraseMatch[0].toLowerCase().replace(/\s+/g, '_')}`);
  for (const file of files) {
    for (const tok of tokenizeEngineeringText(file)) {
      if (SECURITY_TOKENS.has(tok)) found.add(`file_security:${tok}`);
      if (MIGRATION_TOKENS.has(tok)) found.add(`file_migration:${tok}`);
    }
  }
  return [...found];
}

function detectDependencyRiskSignals(text) {
  const signals = [];
  if (SHARED_CONTRACT_RE.test(text)) signals.push('dep:shared_contract');
  if (BARREL_RE.test(text)) signals.push('dep:barrel_export');
  if (BEHAVIOR_CHANGE_RE.test(text)) signals.push('dep:behavior_change');
  if (TRANSITIVE_GRAPH_RE.test(text)) signals.push('dep:transitive_graph');
  if (AMBIGUITY_RE.test(text)) signals.push('dep:ambiguous_target');
  if (ARCHITECTURE_RE.test(text)) signals.push('dep:architecture');
  return signals;
}

function resolveVerificationState(taskState) {
  if (typeof taskState?.verificationState === 'string' && VERIFICATION_STATES.has(taskState.verificationState)) {
    return taskState.verificationState;
  }
  if (taskState?.hasFailedVerification) return 'failed';
  return 'not_verified';
}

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
 * Layered, evidence-gated activation decision engine.
 * Separates task intent, known/missing/inferred evidence, dependency risk,
 * and verification state. Never converts missing evidence into proof of safety.
 */
export function evaluateActivationDecision(classification, { mode = 'always-on', workspaceAuthorized = false } = {}) {
  const complexity = classification?.complexity || 'UNKNOWN';
  const pipeline = classification?.recommended_pipeline || recommendedPipelineFor(complexity);
  const signals = Array.isArray(classification?.signals) ? classification.signals : [];
  const nativeSufficient = Boolean(classification?.native_sufficient || signals.includes('native_sufficient'));
  const verificationState = classification?.verification_state || 'not_verified';
  const evidence = classification?.evidence || {
    known: {},
    missing: ['changed_files', 'blast_radius', 'verification_state'],
    inferred: signals,
  };
  const riskLevel = classification?.dependency_risk || (complexity === 'CRITICAL' ? 'critical' : (complexity === 'COMPLEX' ? 'high' : 'low'));

  if (mode !== 'always-on' || !workspaceAuthorized) {
    return {
      decision: 'NATIVE_FIRST',
      action: 'native_only',
      recommendation: 'NOT_NEEDED',
      risk_level: riskLevel,
      expected_value: 'none',
      expected_incremental_value: 'none',
      estimated_additional_cost: 'zero',
      native_sufficient: true,
      verification_state: verificationState,
      evidence,
      escalation_conditions: mode !== 'always-on' ? ['enable always-on mode'] : ['authorize workspace via pilah allow'],
      pipeline,
      reason: mode !== 'always-on' ? 'Mode is not always-on.' : 'Workspace is not authorized (fail-closed).',
      injectMessage: null,
    };
  }

  if (complexity === 'CRITICAL') {
    return {
      decision: 'VERIFY_REQUIRED',
      action: 'suggest_impact_and_verify',
      recommendation: 'REQUIRED',
      risk_level: 'critical',
      expected_value: 'high',
      expected_incremental_value: 'high',
      estimated_additional_cost: 'lazy_mcp_discovery_plus_call',
      native_sufficient: false,
      verification_state: verificationState,
      evidence,
      escalation_conditions: ['security/migration/breaking-contract risk detected'],
      pipeline,
      reason: 'Critical security, migration, or breaking-contract risk requires impact analysis and persisted verification.',
      injectMessage: '[PILAH:CRITICAL] High-risk task: run pilah_impact(workspace,changed) via call_mcp_tool (ServerName: pilah_pilah) first; use pilah_verify only when persisting a formal acceptance plan/report.',
    };
  }

  if (nativeSufficient) {
    return {
      decision: 'NATIVE_FIRST',
      action: 'native_only',
      recommendation: 'NOT_NEEDED',
      risk_level: 'none',
      expected_value: 'low',
      expected_incremental_value: 'none',
      estimated_additional_cost: 'zero',
      native_sufficient: true,
      verification_state: verificationState,
      evidence,
      escalation_conditions: ['changed_files >= 4', 'blast_radius >= 6', 'security_signal_detected', 'dependency_risk_escalated'],
      pipeline,
      reason: 'Deterministic local symbol rename or exact-string replacement with no shared-contract, ambiguity, or security risk; native search/edit avoids lazy-MCP discovery overhead.',
      injectMessage: null,
    };
  }

  if (complexity === 'COMPLEX') {
    const hasHighRiskSignal =
      signals.includes('dep:transitive_graph') ||
      signals.includes('dep:shared_contract') ||
      signals.includes('dep:barrel_export') ||
      signals.includes('dep:behavior_change') ||
      signals.includes('dep:ambiguous_target') ||
      signals.includes('dep:architecture') ||
      signals.includes('failed_verification') ||
      (evidence?.known?.changed_files_count ?? 0) >= 4 ||
      (evidence?.known?.blast_radius ?? 0) >= 6;

    if (!hasHighRiskSignal) {
      return {
        decision: 'NATIVE_FIRST',
        action: 'native_only',
        recommendation: 'NOT_NEEDED',
        risk_level: 'low',
        expected_value: 'low',
        expected_incremental_value: 'none',
        estimated_additional_cost: 'zero',
        native_sufficient: true,
        verification_state: verificationState,
        evidence,
        escalation_conditions: ['dep:transitive_graph', 'dep:shared_contract', 'dep:barrel_export', 'changed_files >= 4', 'blast_radius >= 6'],
        pipeline,
        reason: 'Generic complex keyword without concrete multi-hop, barrel, shared-contract, ambiguity, or multi-file evidence; suppressed to avoid passive hint noise and lazy-MCP discovery tax.',
        injectMessage: null,
      };
    }

    const isRequired = riskLevel === 'high' && (
      signals.includes('dep:transitive_graph') ||
      signals.includes('dep:shared_contract') ||
      signals.includes('dep:barrel_export') ||
      signals.includes('dep:ambiguous_target') ||
      signals.includes('failed_verification')
    );
    return {
      decision: isRequired ? 'IMPACT_REQUIRED' : 'IMPACT_RECOMMENDED',
      action: 'suggest_impact',
      recommendation: isRequired ? 'REQUIRED' : 'RECOMMENDED',
      risk_level: riskLevel,
      expected_value: 'high',
      expected_incremental_value: 'high',
      estimated_additional_cost: 'lazy_mcp_discovery_plus_call',
      native_sufficient: false,
      verification_state: verificationState,
      evidence,
      escalation_conditions: ['security/migration signal escalates to VERIFY_REQUIRED'],
      pipeline,
      reason: 'Shared contract, barrel export, transitive dependency, ambiguity, or multi-file risk benefits from static graph impact.',
      injectMessage: '[PILAH:COMPLEX] Cross-file dependency risk: consider pilah_impact(workspace,changed) via call_mcp_tool (ServerName: pilah_pilah) when native search cannot prove transitive consumers/tests.',
    };
  }

  return {
    decision: 'NATIVE_FIRST',
    action: 'native_only',
    recommendation: 'NOT_NEEDED',
    risk_level: riskLevel,
    expected_value: 'low',
    expected_incremental_value: 'low',
    estimated_additional_cost: 'zero',
    native_sufficient: true,
    verification_state: verificationState,
    evidence,
    escalation_conditions: ['changed_files >= 4', 'blast_radius >= 6', 'shared_contract_or_security_signal'],
    pipeline,
    reason: 'Localized or routine task handled efficiently by native tools without MCP overhead.',
    injectMessage: null,
  };
}

export function buildActivationPolicy(classification, { mode = 'always-on', workspaceAuthorized = false } = {}) {
  return evaluateActivationDecision(classification, { mode, workspaceAuthorized });
}

/**
 * Deterministic, local-only layered task classifier.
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
  const hasBlastRadius = Number.isFinite(graphMetrics?.blastRadius);
  const blastRadius = hasBlastRadius ? graphMetrics.blastRadius : 0;
  const hasBreakingChanges = Boolean(taskState?.hasBreakingChanges);
  const hasFailedVerification = Boolean(taskState?.hasFailedVerification || taskState?.verificationState === 'failed');
  const verificationState = resolveVerificationState(taskState);

  const missingEvidence = [];
  if (files.length === 0) missingEvidence.push('changed_files');
  if (!hasBlastRadius) missingEvidence.push('blast_radius');
  if (verificationState === 'not_verified') missingEvidence.push('verification_state');

  const knownEvidence = {
    changed_files_count: files.length,
    blast_radius: hasBlastRadius ? blastRadius : null,
    has_breaking_changes: hasBreakingChanges,
    verification_state: verificationState,
  };

  if (!text && files.length === 0 && blastRadius === 0 && !hasBreakingChanges && !hasFailedVerification) {
    return {
      complexity: 'UNKNOWN',
      category: 'unknown',
      intent: 'unknown',
      dependency_risk: 'none',
      verification_state: verificationState,
      native_sufficient: false,
      confidence: 0,
      signals: workspaceAuthorized === false ? ['workspace_unauthorized'] : [],
      evidence: { known: knownEvidence, missing: missingEvidence, inferred: [] },
      recommended_pipeline: recommendedPipelineFor('UNKNOWN'),
      reason: 'Insufficient local signals to classify task complexity.',
    };
  }

  if (files.length === 0 && blastRadius === 0 && !hasBreakingChanges && !hasFailedVerification && text.length <= 140 && NON_CODING_RE.test(text)) {
    const nonCodingSignals = workspaceAuthorized === false ? ['keyword:non_coding', 'workspace_unauthorized'] : ['keyword:non_coding'];
    return {
      complexity: 'TRIVIAL',
      category: 'non_coding',
      intent: 'non_coding',
      dependency_risk: 'none',
      verification_state: verificationState,
      native_sufficient: false,
      confidence: 0.9,
      signals: nonCodingSignals,
      evidence: { known: knownEvidence, missing: missingEvidence, inferred: ['keyword:non_coding'] },
      recommended_pipeline: recommendedPipelineFor('TRIVIAL'),
      reason: 'Conversational or non-coding turn requiring no repository work.',
    };
  }

  // Pure read-only informational questions (e.g. "Explain how JWT auth works" or
  // "Where is the migration schema?") must not trigger expensive CRITICAL/COMPLEX
  // activation when there are no changed files and no mutation intent.
  if (files.length === 0 && blastRadius === 0 && !hasBreakingChanges && !hasFailedVerification &&
      text.length <= 240 && READ_ONLY_QUESTION_RE.test(text) && !MUTATION_INTENT_RE.test(text) && !TRANSITIVE_GRAPH_RE.test(text)) {
    const isShortLookup = text.length <= 140 && SIMPLE_RE.test(text);
    const roSignals = workspaceAuthorized === false
      ? ['read_only_question', 'native_sufficient', 'workspace_unauthorized']
      : ['read_only_question', 'native_sufficient'];
    return {
      complexity: isShortLookup ? 'TRIVIAL' : 'SIMPLE',
      category: 'read_only_question',
      intent: 'read_only_question',
      dependency_risk: 'none',
      verification_state: verificationState,
      native_sufficient: true,
      confidence: 0.85,
      signals: roSignals,
      evidence: { known: knownEvidence, missing: missingEvidence, inferred: ['read_only_question'] },
      recommended_pipeline: recommendedPipelineFor(isShortLookup ? 'TRIVIAL' : 'SIMPLE'),
      reason: 'Read-only informational question with no code mutation intent; handled natively.',
    };
  }

  const securitySignals = detectSecuritySignals(text, files);
  const depSignals = detectDependencyRiskSignals(text);
  const hasRenameIntent = RENAME_INTENT_RE.test(text);
  const hasExactReplaceIntent = EXACT_REPLACE_INTENT_RE.test(text);

  const signals = [...securitySignals, ...depSignals];
  if (files.length > 0) signals.push(`changed_files:${files.length}`);
  if (blastRadius > 0) signals.push(`blast_radius:${blastRadius}`);
  if (hasBreakingChanges) signals.push('breaking_change');
  if (hasFailedVerification) signals.push('failed_verification');
  if (workspaceAuthorized === false) signals.push('workspace_unauthorized');

  let complexity = 'SIMPLE';
  let category = 'coding';
  let intent = 'single_file_edit';
  let dependencyRisk = 'low';
  let confidence = 0.65;
  let reason = 'Single-scope or localized change.';
  const docsOnlyFiles = files.length > 0 && files.every((f) => /\.(?:md|txt|rst)$/i.test(f));

  const isCritical = securitySignals.length > 0 || hasBreakingChanges || blastRadius >= 15 || files.length >= 12;
  const isNativeSufficient = (hasRenameIntent || hasExactReplaceIntent) &&
    depSignals.length === 0 &&
    !isCritical &&
    files.length < 4 &&
    blastRadius < 6 &&
    !hasFailedVerification;

  if (isNativeSufficient) signals.push('native_sufficient');

  if (files.length === 0 && blastRadius === 0 && !isCritical && !hasFailedVerification && depSignals.length === 0 && NON_CODING_RE.test(text)) {
    complexity = 'TRIVIAL';
    category = 'non_coding';
    intent = 'non_coding';
    dependencyRisk = 'none';
    confidence = 0.9;
    signals.push('keyword:non_coding');
    reason = 'Conversational or non-coding turn requiring no repository work.';
  } else if (isCritical) {
    complexity = 'CRITICAL';
    category = 'security';
    intent = securitySignals.some((s) => s.includes('migration')) ? 'migration' : 'security';
    dependencyRisk = 'critical';
    confidence = 0.9;
    reason = 'Security-sensitive domain, schema migration, breaking contract, or large blast radius.';
  } else if (isNativeSufficient) {
    complexity = 'MEDIUM';
    category = 'refactoring';
    intent = hasRenameIntent ? 'rename' : 'exact_replace';
    dependencyRisk = 'none';
    confidence = 0.85;
    reason = 'Deterministic local symbol rename or exact-string replacement with no shared-contract or ambiguity risk.';
  } else if (depSignals.length > 0 || COMPLEX_RE.test(text) || blastRadius >= 6 || files.length >= 4 || hasFailedVerification) {
    complexity = 'COMPLEX';
    category = /\brefactor/i.test(text) ? 'refactoring' : (DEBUG_RE.test(text) ? 'debugging' : 'coding');
    intent = depSignals.includes('dep:architecture') ? 'architecture'
      : (depSignals.includes('dep:shared_contract') || depSignals.includes('dep:barrel_export') ? 'shared_contract' : 'dependency');
    dependencyRisk = 'high';
    confidence = 0.85;
    if (COMPLEX_RE.test(text)) signals.push('keyword:complex');
    reason = 'Shared contract, barrel export, transitive dependency, ambiguity, or multi-file scope requiring impact analysis.';
  } else if (DOCS_ONLY_RE.test(text) && !CODE_TARGET_RE.test(text) && (files.length === 0 || docsOnlyFiles) && blastRadius === 0) {
    complexity = files.length === 0 && text.length <= 140 && /\b(explain|show|read|check|find|where\s+is)\b/i.test(text) ? 'TRIVIAL' : 'SIMPLE';
    category = 'documentation';
    intent = 'docs_only';
    dependencyRisk = 'none';
    confidence = 0.85;
    signals.push('keyword:documentation');
    reason = 'Documentation-only task requiring no expensive code graph or test suite runs.';
  } else if (MEDIUM_RE.test(text) || files.length >= 2 || blastRadius >= 2) {
    complexity = 'MEDIUM';
    category = DEBUG_RE.test(text) ? 'debugging' : 'coding';
    intent = DEBUG_RE.test(text) ? 'verification' : 'single_file_edit';
    dependencyRisk = files.length >= 2 || blastRadius >= 2 ? 'medium' : 'low';
    confidence = 0.8;
    if (MEDIUM_RE.test(text)) signals.push('keyword:medium');
    reason = 'Feature, bugfix, or scoped change handled native-first with appropriate verification.';
  } else if (files.length === 0 && text.length > 0 && text.length <= 140 && SIMPLE_RE.test(text)) {
    complexity = 'TRIVIAL';
    category = 'non_coding';
    intent = 'non_coding';
    dependencyRisk = 'none';
    confidence = 0.8;
    signals.push('keyword:trivial');
    reason = 'Read-only lookup or trivial question with no file modifications.';
  } else if (files.length === 1 || (text.length > 0 && SIMPLE_RE.test(text))) {
    complexity = 'SIMPLE';
    category = docsOnlyFiles ? 'documentation' : 'coding';
    intent = docsOnlyFiles ? 'docs_only' : 'single_file_edit';
    dependencyRisk = 'none';
    confidence = 0.75;
    if (SIMPLE_RE.test(text)) signals.push('keyword:simple');
    reason = 'Single-file or low-blast-radius task.';
  }

  return {
    complexity,
    category,
    intent,
    dependency_risk: dependencyRisk,
    verification_state: verificationState,
    native_sufficient: isNativeSufficient,
    confidence,
    signals,
    evidence: {
      known: knownEvidence,
      missing: missingEvidence,
      inferred: signals,
    },
    recommended_pipeline: recommendedPipelineFor(complexity),
    reason,
  };
}
