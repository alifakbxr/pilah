const TYPES = new Set(['bugfix','feature','refactor','review','research','maintenance']);
const COMPLEXITIES = new Set(['low','medium','high']);
const RISKS = new Set(['low','medium','high','critical']);

function inferType(task) {
  if (/\b(?:bug|fix|broken|error|crash|regression|fails?)\b/i.test(task)) return 'bugfix';
  if (/\b(?:add|build|create|implement|introduce|support)\b/i.test(task)) return 'feature';
  if (/\b(?:refactor|restructure|rewrite|migrate|upgrade)\b/i.test(task)) return 'refactor';
  if (/\b(?:review|audit|inspect|security|risk)\b/i.test(task)) return 'review';
  if (/\b(?:research|investigate|compare|understand)\b/i.test(task)) return 'research';
  return 'maintenance';
}
function inferComplexity(task) {
  if (/\b(?:cross[- ]file|multi[- ]file|architecture|integration|migration|concurrent|distributed|monorepo|breaking change)\b/i.test(task) || task.trim().split(/\s+/).length > 18) return 'high';
  if (task.trim().split(/\s+/).length <= 7 && !/\b(?:auth|permission|tenant|payment|billing|checkout|refund|security|delete)\b/i.test(task)) return 'low';
  return 'medium';
}
function inferRisk(task) {
  return /\b(?:auth|authorization|permission|tenant|payment|billing|checkout|refund|migration|secret|credential|security|delete|purge)\b/i.test(task)
    ? 'high' : 'low';
}
function phase(id, objective, doneWhen, evidence, skipIf = null) {
  return {id,objective,done_when:doneWhen,evidence_required:evidence,...(skipIf?{skip_if:skipIf}:{})};
}

export function planTaskWorkflow({
  task,
  complexity=null,
  risk=null,
  scope_known=false,
  requirements_clear=null,
  has_tests=null,
  independent_workstreams=0
}={}) {
  if (typeof task !== 'string' || !task.trim() || task.length > 4000) throw new Error('task must be a non-empty string up to 4000 characters');
  const selectedComplexity=complexity===null?inferComplexity(task):complexity;
  if (!COMPLEXITIES.has(selectedComplexity)) throw new Error('complexity must be low, medium or high');
  if (risk !== null && !RISKS.has(risk)) throw new Error('risk must be low, medium, high or critical');
  if (typeof scope_known !== 'boolean' || (requirements_clear!==null&&typeof requirements_clear !== 'boolean')) throw new Error('scope_known must be a boolean and requirements_clear must be a boolean or null');
  const requirementsClear=requirements_clear===null?/(?:acceptance criteria|expected behavior|given\\s+.+when\\s+.+then|success criteria)/i.test(task):requirements_clear;
  if (has_tests !== null && typeof has_tests !== 'boolean') throw new Error('has_tests must be a boolean or null');
  if (!Number.isSafeInteger(independent_workstreams) || independent_workstreams < 0 || independent_workstreams > 20) throw new Error('independent_workstreams must be an integer from 0 to 20');

  const taskType = inferType(task);
  const selectedRisk = risk || inferRisk(task);
  const simple = selectedComplexity === 'low' && selectedRisk === 'low' && scope_known && requirementsClear;
  const phases = [];
  if (simple) {
    phases.push(
      phase('inspect','Confirm the target file and existing local convention.','The exact change location and expected behavior are clear.','Relevant source and current diff.'),
      phase('implement','Make the smallest complete change.','Only the requested behavior changes.','Focused diff.'),
      phase('verify','Run the narrowest relevant existing check.','Fresh command output matches the requested behavior.','Command, exit code and output.'),
      phase('handoff','Summarize the change and remaining uncertainty.','Changed files and actual verification are reported.','Diff and verification result.')
    );
  } else {
    if (!requirementsClear) phases.push(phase('discovery','Resolve the intended outcome, constraints and acceptance conditions.','Expected behavior, exclusions and success criteria are explicit.','User-confirmed requirements.'));
    if (!scope_known) phases.push(phase('exploration','Trace entry points, similar implementations, dependencies, configuration and project instructions.','Relevant files, callers, boundaries and test candidates are identified.','Source paths, symbol locations and graph evidence.'));
    if (selectedComplexity !== 'low' || selectedRisk !== 'low') phases.push(phase('design','Choose a minimal architecture that fits existing conventions; record meaningful alternatives and trade-offs.','Interfaces, data flow, failure modes and compatibility decisions are explicit.','Decision record tied to existing source.'));
    phases.push(phase('planning','Split the work into independently verifiable tasks with exact files and checks.','Each task has a deliverable, test and rollback or recovery consideration.','Task checklist and acceptance criteria.'));
    phases.push(phase('implementation',taskType === 'bugfix' ? 'Reproduce the failure, verify the failing case, then implement the minimal fix.' : 'Implement in small increments; use test-first changes for behavior and regression risk.','Each increment has a demonstrated test or explicit reason why a test cannot be added.','Failing test, passing test, focused diff.'));
    if (selectedComplexity === 'high' || selectedRisk === 'high' || selectedRisk === 'critical' || taskType === 'review') {
      phases.push(phase('review','Review the changed lines for correctness, security, project-rule compliance and unintended behavior.','Every reported issue has source evidence and a concrete reproduction or is marked as an unverified candidate.','Changed-line locations, rule references, impact graph and findings.'));
    }
    phases.push(
      phase('verification','Run fresh, relevant checks and test negative paths; re-check source freshness after the final edit.','Every required criterion is passed, failed, blocked or explicitly not tested.','Exact commands, exit codes, named test cases and current revision.'),
      phase('handoff','Report what changed, what was verified, what remains uncertain and the next safe action.','No completion claim exceeds the available evidence.','Diff, test output, unresolved risks and handoff notes.')
    );
  }

  const approvalRequired = !simple && (!requirementsClear || !scope_known || selectedRisk === 'high' || selectedRisk === 'critical' || selectedComplexity === 'high');
  return {
    action:'workflow',
    task_type:taskType,
    complexity:selectedComplexity,
    risk:selectedRisk,
    mode:simple?'minimal':'adaptive',
    phases,
    approval_gates:{
      clarify_before_design:!requirementsClear,
      confirm_scope_before_implementation:!scope_known,
      user_approval_required_before_high_impact_changes:approvalRequired,
      user_approval_required_before_instruction_edits:true,
      user_approval_required_before_agent_delegation:true
    },
    verification_policy:{
      test_first_for_behavior_changes:taskType==='bugfix'||taskType==='feature'||taskType==='refactor',
      verify_after_final_edit:true,
      require_named_evidence_for_claims:true,
      unrun_checks_remain_not_tested:true,
      has_tests_declared:has_tests,
      independent_workstreams_advisory:independent_workstreams
    },
    execution:{
      host:'Antigravity',
      automatic_tool_calls:0,
      automatic_worker_launch:false,
      automatic_file_writes:false,
      automatic_command_execution:false
    },
    uncertainty:[
      'Task classification and risk are deterministic text heuristics unless the caller supplied explicit values.',
      'PILAH does not verify that a phase was completed; the host must provide source and test evidence.',
      'Parallel work is only suitable when file ownership and dependencies are independently confirmed.'
    ]
  };
}
