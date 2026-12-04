import test from 'node:test';
import assert from 'node:assert/strict';
import {planTaskWorkflow} from '../src/task-workflow.mjs';

test('simple, scoped task receives a minimal native-first workflow',()=>{
 const result=planTaskWorkflow({task:'Change an isolated button label',complexity:'low',risk:'low',scope_known:true,requirements_clear:true});
 assert.equal(result.mode,'minimal');
 assert.deepEqual(result.phases.map(x=>x.id),['inspect','implement','verify','handoff']);
 assert.equal(result.execution.automatic_tool_calls,0);
 assert.equal(result.execution.automatic_file_writes,false);
});

test('complex feature receives discovery, exploration, design, implementation, review and verification gates',()=>{
 const result=planTaskWorkflow({
  task:'Implement tenant authorization and payment checkout across API and UI',
  complexity:'high',
  scope_known:false,
  requirements_clear:false,
  has_tests:true,
  independent_workstreams:2
 });
 assert.equal(result.task_type,'feature');
 assert.equal(result.risk,'high');
 assert.equal(result.mode,'adaptive');
 const phases=result.phases.map(x=>x.id);
 for(const phase of ['discovery','exploration','design','planning','implementation','review','verification','handoff'])assert.ok(phases.includes(phase));
 assert.equal(result.approval_gates.user_approval_required_before_high_impact_changes,true);
 assert.equal(result.verification_policy.test_first_for_behavior_changes,true);
 assert.equal(result.verification_policy.unrun_checks_remain_not_tested,true);
});

test('bugfix classification requires reproduction and test-first verification',()=>{
 const result=planTaskWorkflow({task:'Fix regression in payment authorization',complexity:'medium',scope_known:true,requirements_clear:true});
 assert.equal(result.task_type,'bugfix');
 const implementation=result.phases.find(x=>x.id==='implementation');
 assert.ok(implementation.objective.includes('Reproduce the failure'));
 assert.equal(result.verification_policy.test_first_for_behavior_changes,true);
});

test('workflow rejects invalid or unbounded inputs',()=>{
 assert.throws(()=>planTaskWorkflow({task:' '}),/non-empty/);
 assert.throws(()=>planTaskWorkflow({task:'Fix a bug',complexity:'extreme'}),/complexity/);
 assert.throws(()=>planTaskWorkflow({task:'Fix a bug',risk:'unknown'}),/risk/);
 assert.throws(()=>planTaskWorkflow({task:'Fix a bug',independent_workstreams:21}),/independent_workstreams/);
});
