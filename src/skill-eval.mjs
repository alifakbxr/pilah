/**
 * PILAH Clean-Room Skill Quality & Trigger Rubric Evaluator (P1)
 * Inspired by deterministic rubric scoring (zero LLM calls).
 * Evaluates discovered skills for trigger clarity, bounded scope, and hygiene.
 */

export function evaluateSkillRubric(skill = {}) {
  const name = String(skill.name || '').trim();
  const description = String(skill.description || '').trim();
  const scope = String(skill.scope || 'unknown');
  const symlinked = Boolean(skill.symlinked);
  const disableAuto = Boolean(skill.disableModelInvocation);

  const findings = [];
  let score = 100;

  if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*(?::[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(name)) {
    score -= 30;
    findings.push({ code: 'invalid_skill_name', severity: 'high', message: 'Skill name must be kebab-case (or namespace:name).' });
  }

  if (!description) {
    score -= 40;
    findings.push({ code: 'missing_description', severity: 'high', message: 'Skill description is empty; automatic trigger routing cannot match it.' });
  } else {
    if (description.length < 20) {
      score -= 15;
      findings.push({ code: 'vague_description', severity: 'medium', message: 'Description is under 20 characters; add explicit trigger verbs and domain nouns.' });
    }
    if (description.length > 350) {
      score -= 10;
      findings.push({ code: 'oversized_description', severity: 'low', message: 'Description exceeds 350 characters; keep metadata concise to minimize catalog prompt tax.' });
    }
    if (!/\b(use when|when|for|audit|build|test|debug|deploy|review|analyze|generate|manage)\b/i.test(description)) {
      score -= 10;
      findings.push({ code: 'missing_trigger_cue', severity: 'low', message: 'Add an explicit activation cue (e.g., "Use when...") for deterministic routing.' });
    }
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const grade = finalScore >= 90 ? 'A' : finalScore >= 75 ? 'B' : finalScore >= 60 ? 'C' : 'Needs Review';

  return {
    name: name || 'unknown',
    scope,
    symlinked,
    disable_model_invocation: disableAuto,
    score: finalScore,
    grade,
    findings,
  };
}

export function assessSkillCatalogQuality(skills = []) {
  const list = Array.isArray(skills) ? skills : [];
  const evaluations = list.map(evaluateSkillRubric);
  const avgScore = evaluations.length
    ? Math.round(evaluations.reduce((s, e) => s + e.score, 0) / evaluations.length)
    : null;

  return {
    total_evaluated: evaluations.length,
    average_score: avgScore,
    passing_count: evaluations.filter(e => e.score >= 75).length,
    symlinked_count: evaluations.filter(e => e.symlinked).length,
    evaluations,
  };
}
