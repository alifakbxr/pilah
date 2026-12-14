export const TASK_COMPLEXITY = new Set([
  'TRIVIAL',
  'SIMPLE',
  'MEDIUM',
  'COMPLEX',
  'CRITICAL',
  'UNKNOWN',
]);

const CRITICAL_RE = /\b(security|auth|authentication|authorization|credential|secret|token|migration|drop\s+table|truncate|schema\s+change|rls|permission|vulnerability|cve|exploit|production|deploy|rollback)\b/i;
const COMPLEX_RE = /\b(refactor|architect|architecture|cross-file|cross-module|multi-file|audit|benchmark|re-engineer|harness|pipeline|orchestrat|concurrency|race\s+condition|upgrade|backward\s+compat)\b/i;
const MEDIUM_RE = /\b(bug|fix|feature|implement|add|update|test|regression|endpoint|handler|component|hook|integrat|verify|debug)\b/i;
const SIMPLE_RE = /\b(typo|rename|comment|format|lint|explain|locate|find|where\s+is|show|read|check)\b/i;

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
      confidence: 0,
      signals,
      recommended_pipeline: recommendedPipelineFor('UNKNOWN'),
      reason: 'Insufficient local signals to classify task complexity.',
    };
  }

  let complexity = 'SIMPLE';
  let confidence = 0.65;
  let reason = 'Single-scope or localized change.';

  if (CRITICAL_RE.test(text) || hasBreakingChanges || blastRadius >= 15 || files.length >= 12) {
    complexity = 'CRITICAL';
    confidence = 0.9;
    if (CRITICAL_RE.test(text)) signals.push('keyword:critical');
    reason = 'High-risk domain, large blast radius, or schema/security impact.';
  } else if (COMPLEX_RE.test(text) || blastRadius >= 6 || files.length >= 4 || hasFailedVerification) {
    complexity = 'COMPLEX';
    confidence = 0.85;
    if (COMPLEX_RE.test(text)) signals.push('keyword:complex');
    reason = 'Multi-file or cross-module scope requiring impact and verification.';
  } else if (MEDIUM_RE.test(text) || files.length >= 2 || blastRadius >= 2) {
    complexity = 'MEDIUM';
    confidence = 0.8;
    if (MEDIUM_RE.test(text)) signals.push('keyword:medium');
    reason = 'Feature, bugfix, or multi-file change benefiting from context + verification.';
  } else if (files.length === 0 && text.length > 0 && text.length <= 140 && SIMPLE_RE.test(text)) {
    complexity = 'TRIVIAL';
    confidence = 0.8;
    signals.push('keyword:trivial');
    reason = 'Read-only lookup or trivial question with no file modifications.';
  } else if (files.length === 1 || (text.length > 0 && SIMPLE_RE.test(text))) {
    complexity = 'SIMPLE';
    confidence = 0.75;
    if (SIMPLE_RE.test(text)) signals.push('keyword:simple');
    reason = 'Single-file or low-blast-radius task.';
  }

  return {
    complexity,
    confidence,
    signals,
    recommended_pipeline: recommendedPipelineFor(complexity),
    reason,
  };
}
