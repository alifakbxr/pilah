function normalizeEfficiencyProfile(input) {
  const value = String(input || '').trim().toLowerCase();
  if (['small', 'fast', 'economy', 'light', 'low'].includes(value)) return 'fast_lean';
  if (['large', 'high_risk', 'deep', 'audit', 'thorough', 'high'].includes(value)) return 'deep_audit';
  return 'balanced';
}

const RISK_RE = /\b(?:auth|authorization|permission|tenant|payment|billing|checkout|refund|migration|secret|credential|security|delete|purge|crypto|token)\b/i;
const COMPLEX_RE = /\b(?:cross[- ]file|multi[- ]file|architecture|integration|migration|concurrent|distributed|monorepo|breaking change|refactor|upgrade)\b/i;

export function selectAdaptiveStrategy({
  task = '',
  repoFiles = 0,
  affectedFiles = 0,
  complexity = null,
  risk = null,
  scopeKnown = false
} = {}) {
  const text = String(task || '').trim();
  const wordCount = text ? text.split(/\s+/).length : 0;
  const resolvedRisk = risk || (RISK_RE.test(text) ? 'high' : 'low');
  const resolvedComplexity = complexity || (
    COMPLEX_RE.test(text) || wordCount > 18 || affectedFiles > 10
      ? 'high'
      : (wordCount <= 7 && affectedFiles <= 2 && resolvedRisk === 'low' ? 'low' : 'medium')
  );

  let tier;
  if (resolvedRisk === 'high' || resolvedRisk === 'critical') {
    tier = 'high_risk';
  } else if (resolvedComplexity === 'high' || affectedFiles > 10 || repoFiles > 500) {
    tier = 'large';
  } else if (resolvedComplexity === 'medium' || affectedFiles > 2 || repoFiles > 150 || !scopeKnown) {
    tier = 'medium';
  } else {
    tier = 'small';
  }

  const strategies = {
    small: {
      tier: 'small',
      role_topology: ['maker', 'lightweight_verify'],
      recommended_budget_tokens: 1200,
      exploration_cap_files: 4,
      verification_gate: 'narrow_targeted_check',
      approval_required: false,
      multi_agent_policy: 'single_agent_preferred',
      rationale: 'Scoped, low-risk task: stay native-first with minimal context and fast targeted verification.'
    },
    medium: {
      tier: 'medium',
      role_topology: ['planner', 'maker', 'test_verify'],
      recommended_budget_tokens: 2500,
      exploration_cap_files: 10,
      verification_gate: 'affected_suite_check',
      approval_required: false,
      multi_agent_policy: 'single_agent_preferred',
      rationale: 'Moderate scope or repo size: run targeted impact analysis, incremental reads, and regression verification.'
    },
    large: {
      tier: 'large',
      role_topology: ['planner', 'impact_analysis', 'maker', 'checker', 'verify'],
      recommended_budget_tokens: 4500,
      exploration_cap_files: 18,
      verification_gate: 'full_regression_and_checker_audit',
      approval_required: true,
      multi_agent_policy: 'optional_when_file_ownership_independent',
      rationale: 'Large or cross-file task: use structured planning, bounded context budgeting, and Maker-Checker separation.'
    },
    high_risk: {
      tier: 'high_risk',
      role_topology: ['planner', 'isolated_maker', 'checker', 'independent_verify', 'human_approval'],
      recommended_budget_tokens: 5000,
      exploration_cap_files: 20,
      verification_gate: 'independent_evidence_and_negative_paths',
      approval_required: true,
      multi_agent_policy: 'checker_isolation_recommended',
      rationale: 'High-risk security/data/billing domain: require explicit approval, independent Checker review, and negative-path evidence.'
    }
  };

  return {
    profile: normalizeEfficiencyProfile(tier),
    ...strategies[tier],
    worker_overhead_guard: {
      allow_multi_agent: tier === 'large' || tier === 'high_risk',
      reason: (tier === 'small' || tier === 'medium')
        ? 'Native single-agent execution is cheaper and avoids worker coordination overhead.'
        : 'Multi-agent delegation permitted only when file ownership is independently partitioned.'
    },
    inputs: {
      repo_files: Number(repoFiles) || 0,
      affected_files: Number(affectedFiles) || 0,
      complexity: resolvedComplexity,
      risk: resolvedRisk,
      scope_known: Boolean(scopeKnown)
    }
  };
}
