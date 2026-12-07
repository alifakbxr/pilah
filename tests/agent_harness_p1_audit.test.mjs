import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Engine} from '../src/engine.mjs';
import {authorizeWorkspace,invalidateWorkspaceCache} from '../src/security.mjs';

function fixture(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-task-audit-'));
 const home=path.join(base,'home'),root=path.join(base,'workspace'),data=path.join(base,'data');
 fs.mkdirSync(home,{recursive:true});fs.mkdirSync(root,{recursive:true});
 const previous={};
 for(const key of ['HOME','USERPROFILE','APPDATA','PILAH_DATA_DIR','PLUGIN_DATA','ANTIGRAVITY_APP_DATA_DIR','ANTIGRAVITY_CONVERSATION_ID'])previous[key]=process.env[key];
 process.env.HOME=home;process.env.USERPROFILE=home;
 process.env.APPDATA=path.join(home,'AppData','Roaming');
 process.env.PILAH_DATA_DIR=data;
 delete process.env.PLUGIN_DATA;delete process.env.ANTIGRAVITY_APP_DATA_DIR;delete process.env.ANTIGRAVITY_CONVERSATION_ID;
 invalidateWorkspaceCache();
 authorizeWorkspace(root);
 const write=(rel,value)=>{
  const full=path.join(root,rel);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,value);
 };
 return {base,home,root,data,previous,write};
}
async function withEngine(fn){
 const f=fixture();let engine;
 try{
  engine=new Engine();
  return await fn(engine,f);
 }finally{
  engine?.close();
  invalidateWorkspaceCache();
  for(const [key,value] of Object.entries(f.previous)){
   if(value===undefined)delete process.env[key];else process.env[key]=value;
  }
  fs.rmSync(f.base,{recursive:true,force:true});
 }
}
function prepareTask(engine,root,criteria,owner='audit-maker-session-2026'){
 engine.context({workspace:root,action:'inspect'});
 const task=engine.evidence({workspace:root,operation:'task_start',task_summary:'Implement the requested acceptance contract',
  conversation_id:owner,criteria});
 const checkpoint=engine.evidence({workspace:root,operation:'task_checkpoint',id:task.task_id,v1:1,status:'verification',
  completed:['Implementation checkpoint recorded'],pending_tests:['Review the named acceptance assertions'],
  decisions:['Keep the acceptance scope frozen'],next_steps:['Run the named tests']});
 return {task,checkpoint,owner};
}
function reviewPin(engine,root){
 const packet=engine.verify({workspace:root,operation:'review'});
 return {source_revision:packet.revision,review_context_sha:packet.review_context_sha};
}

test('task audit passes only with a pinned reviewer, exact frozen plan and current named machine evidence',()=>withEngine((engine,f)=>{
 const acceptance=['Reject invalid signatures','Ignore duplicate event IDs'];
 f.write('src/webhook.js','export function acceptWebhook(signature,eventId){ return Boolean(signature && eventId) }\n');
 f.write('tests/report.tap','TAP version 13\nok 1 - Reject invalid signatures\nok 2 - Ignore duplicate event IDs\n1..2\n');
 engine.context({workspace:f.root,action:'inspect'});
 const {task,checkpoint,owner}=prepareTask(engine,f.root,acceptance);
 const plan=engine.verify({workspace:f.root,operation:'plan',criteria:acceptance,persist_plan:true,task_id:task.task_id});
 assert.equal(plan.scope_persisted,true);
 assert.equal(plan.criteria.length,2);
 assert.equal(plan.revision,checkpoint.source_revision);

 const assessed=engine.verify({workspace:f.root,operation:'assess',plan_id:plan.plan_id,criteria:plan.criteria.map(c=>({
  id:c.id,artifact:'tests/report.tap',test_name:c.description
 }))});
 assert.equal(assessed.verdict,'passed');
 assert.ok(assessed.criteria.every(c=>c.status==='passed'&&c.evidence_id));

 const linked=engine.evidence({workspace:f.root,operation:'task_handoff',id:task.task_id,
  conversation_id:'audit-checker-session-2026',parent_conversation_id:owner,role:'reviewer'});
 assert.equal(linked.role,'reviewer');
 const active=path.join(engine.store.base,'active-session.json');
 fs.writeFileSync(active,JSON.stringify({latest:{conversationId:'audit-checker-session-2026'}}),{mode:0o600});
 try{fs.chmodSync(active,0o600)}catch{}
 const pin=reviewPin(engine,f.root);
 const reviewed=engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,audit:{
  task_version:checkpoint.version,checkpoint_sequence:checkpoint.sequence,
  source_revision:pin.source_revision,review_context_sha:pin.review_context_sha,
  criteria:plan.criteria.map(c=>({id:c.id,status:'pass',evidence_refs:[assessed.criteria.find(x=>x.id===c.id).evidence_id]})),
  manual_checks:['Confirm the webhook replay behavior in the staging environment.'],
  surgical_scope:{files:['src/webhook.js'],symbols:['acceptWebhook']}
 }});
 assert.equal(reviewed.verdict,'pass');
 assert.equal(reviewed.assurance,'reviewer_report_only');
 assert.equal(reviewed.ready_for_human_acceptance,false);
 assert.equal(reviewed.reviewer.conversation_linked,true);
 assert.equal(reviewed.reviewer.role,'reviewer');
 assert.equal(reviewed.reviewer.identity_attested,false);
 assert.equal(reviewed.criteria.length,2);
 assert.equal(engine.store.get('SELECT COUNT(*) AS n FROM task_reviews WHERE task_id=?',task.task_id).n,1);
 assert.equal(engine.store.get('SELECT COUNT(*) AS n FROM task_verification_links WHERE task_id=?',task.task_id).n,1);
 const row=engine.store.get('SELECT * FROM task_reviews WHERE id=?',reviewed.review_id);
 assert.equal(row.verdict,'pass');
 assert.throws(()=>engine.store.run('UPDATE task_reviews SET verdict=? WHERE id=?','fail',reviewed.review_id),/append-only/i);
}));

test('task audit fails closed for missing reviewer linkage and stale task/version pins',()=>withEngine((engine,f)=>{
 const acceptance=['Reject invalid signatures'];
 f.write('src/auth.js','export function verify(value){ return Boolean(value) }\n');
 f.write('tests/report.tap','TAP version 13\nok 1 - Reject invalid signatures\n1..1\n');
 engine.context({workspace:f.root,action:'inspect'});
 const {task,checkpoint,owner}=prepareTask(engine,f.root,acceptance,'audit-owner-session-2026');
 const plan=engine.verify({workspace:f.root,operation:'plan',criteria:acceptance,persist_plan:true,task_id:task.task_id});
 const assessed=engine.verify({workspace:f.root,operation:'assess',plan_id:plan.plan_id,criteria:plan.criteria.map(c=>({
  id:c.id,artifact:'tests/report.tap',test_name:c.description
 }))});
 const pin=reviewPin(engine,f.root);
 const evidenceRef=assessed.criteria[0].evidence_id;
 const audit={
  task_version:checkpoint.version,checkpoint_sequence:checkpoint.sequence,
  source_revision:pin.source_revision,review_context_sha:pin.review_context_sha,
  criteria:[{id:plan.criteria[0].id,status:'pass',evidence_refs:[evidenceRef]}]
 };

 const unlinked=engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,audit});
 assert.equal(unlinked.verdict,'inconclusive');
 assert.equal(unlinked.reviewer.conversation_linked,false);
 assert.equal(unlinked.reviewer.identity_attested,false);

 engine.evidence({workspace:f.root,operation:'task_handoff',id:task.task_id,conversation_id:'audit-checker-session-2026',
  parent_conversation_id:owner,role:'reviewer'});
 const active=path.join(engine.store.base,'active-session.json');
 fs.writeFileSync(active,JSON.stringify({latest:{conversationId:'audit-checker-session-2026'}}),{mode:0o600});
 const stale=engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,
  audit:{...audit,task_version:1}});
 assert.equal(stale.verdict,'stale');
 assert.equal(stale.criteria[0].status,'stale');
 assert.ok(stale.stale_reasons.some(x=>x.includes('Task version')));
}));

test('task audit requires exact criteria, concrete FAIL findings and safe indexed scope paths',()=>withEngine((engine,f)=>{
 const acceptance=['Reject invalid signatures'];
 f.write('src/auth.js','export function verify(value){ return Boolean(value) }\n');
 engine.context({workspace:f.root,action:'inspect'});
 const {task,checkpoint,owner}=prepareTask(engine,f.root,acceptance,'audit-fail-owner-2026');
 const plan=engine.verify({workspace:f.root,operation:'plan',criteria:acceptance,persist_plan:true,task_id:task.task_id});
 engine.evidence({workspace:f.root,operation:'task_handoff',id:task.task_id,conversation_id:'audit-fail-checker-2026',
  parent_conversation_id:owner,role:'reviewer'});
 const active=path.join(engine.store.base,'active-session.json');
 fs.writeFileSync(active,JSON.stringify({latest:{conversationId:'audit-fail-checker-2026'}}),{mode:0o600});
 const pin=reviewPin(engine,f.root);
 const base={task_version:checkpoint.version,checkpoint_sequence:checkpoint.sequence,
  source_revision:pin.source_revision,review_context_sha:pin.review_context_sha};
 assert.throws(()=>engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,
  audit:{...base,criteria:[]}}),/exactly match/i);
 assert.throws(()=>engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,
  audit:{...base,criteria:[{id:plan.criteria[0].id,status:'fail'}]}}),/concrete finding/i);
 assert.throws(()=>engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,
  audit:{...base,criteria:[{id:plan.criteria[0].id,status:'fail'}],findings:[{
   criterion_id:plan.criteria[0].id,severity:'high',path:'../secret.js',line:1,
   failure_mechanism:'The function bypasses signature verification.',impact:'Forged requests are accepted.'
  }]}}),/Unsafe relative/i);
 const failed=engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,
  audit:{...base,criteria:[{id:plan.criteria[0].id,status:'fail'}],findings:[{
   criterion_id:plan.criteria[0].id,severity:'high',path:'src/auth.js',line:1,
   failure_mechanism:'The function accepts any truthy value without verifying the signature.',impact:'Forged requests can pass the authentication boundary.'
  }]}});
 assert.equal(failed.verdict,'fail');
 assert.equal(failed.findings.length,1);
}));

test('non-local security criteria cannot PASS from local TAP evidence or reviewer prose',()=>withEngine((engine,f)=>{
 const description='Reject authorization bypasses';
 const planCriterion={id:'security-authorization-boundary',description,evidence_type:'security',
  given:'An actor has no valid authorization',when:'The actor requests a protected resource',then:'The request is denied'};
 f.write('src/auth.js','export function allow(){ return false }\n');
 f.write('tests/report.tap','TAP version 13\nok 1 - Reject authorization bypasses\n1..1\n');
 engine.context({workspace:f.root,action:'inspect'});
 const {task,checkpoint,owner}=prepareTask(engine,f.root,[description],'audit-security-owner-2026');
 const plan=engine.verify({workspace:f.root,operation:'plan',criteria:[planCriterion],persist_plan:true,task_id:task.task_id});
 const assessed=engine.verify({workspace:f.root,operation:'assess',plan_id:plan.plan_id,criteria:[{
  id:planCriterion.id,artifact:'tests/report.tap',test_name:description
 }]});
 assert.equal(assessed.criteria[0].status,'inconclusive');
 engine.evidence({workspace:f.root,operation:'task_handoff',id:task.task_id,conversation_id:'audit-security-checker-2026',
  parent_conversation_id:owner,role:'reviewer'});
 const active=path.join(engine.store.base,'active-session.json');
 fs.writeFileSync(active,JSON.stringify({latest:{conversationId:'audit-security-checker-2026'}}),{mode:0o600});
 const pin=reviewPin(engine,f.root);
 const report=engine.evidence({workspace:f.root,operation:'audit',id:task.task_id,plan_id:plan.plan_id,audit:{
  task_version:checkpoint.version,checkpoint_sequence:checkpoint.sequence,source_revision:pin.source_revision,
  review_context_sha:pin.review_context_sha,criteria:[{id:planCriterion.id,status:'pass',evidence_refs:[assessed.criteria[0].evidence_id]}],
  manual_checks:['A reviewer says the authorization flow looks correct.']
 }});
 assert.equal(report.verdict,'inconclusive');
 assert.match(report.criteria[0].reason,/cannot independently attest security/);
}));


test('task audit rejects a persisted acceptance plan owned by a different task',()=>withEngine((engine,f)=>{
 const acceptance=['Reject invalid signatures'];
 f.write('src/auth.js','export function verify(value){ return Boolean(value) }\n');
 engine.context({workspace:f.root,action:'inspect'});
 const first=prepareTask(engine,f.root,acceptance,'cross-task-owner-one-2026');
 const second=prepareTask(engine,f.root,acceptance,'cross-task-owner-two-2026');
 const unbound=engine.verify({workspace:f.root,operation:'plan',criteria:acceptance,persist_plan:true});
 const plan=engine.verify({workspace:f.root,operation:'plan',criteria:acceptance,persist_plan:true,task_id:first.task.task_id});
 assert.equal(engine.store.get('SELECT task_id FROM task_acceptance_plans WHERE plan_id=?',plan.plan_id).task_id,first.task.task_id);
 const unboundPin=reviewPin(engine,f.root);
 assert.throws(()=>engine.evidence({workspace:f.root,operation:'audit',id:first.task.task_id,plan_id:unbound.plan_id,audit:{
  task_version:first.checkpoint.version,checkpoint_sequence:first.checkpoint.sequence,source_revision:unboundPin.source_revision,
  review_context_sha:unboundPin.review_context_sha,criteria:[{id:unbound.criteria[0].id,status:'inconclusive'}]
 }}),/not explicitly bound to this task/i);
 const checkpoint=second.checkpoint; const pin=reviewPin(engine,f.root);
 assert.throws(()=>engine.evidence({workspace:f.root,operation:'audit',id:second.task.task_id,plan_id:plan.plan_id,audit:{
  task_version:checkpoint.version,checkpoint_sequence:checkpoint.sequence,source_revision:pin.source_revision,
  review_context_sha:pin.review_context_sha,criteria:[{id:plan.criteria[0].id,status:'inconclusive'}]
 }}),/not explicitly bound to this task/i);
}));


test('task acceptance plan relation rejects cross-workspace task and plan bindings at the database boundary',()=>withEngine((engine,f)=> {
 const acceptance=['Reject invalid signatures'];
 f.write('src/auth.js','export function verify(value){ return Boolean(value) }\\n');
 engine.context({workspace:f.root,action:'inspect'});
 const first=prepareTask(engine,f.root,acceptance,'workspace-one-owner-2026');
 const firstWorkspaceId=engine.store.register(f.root);

 const secondRoot=path.join(f.base,'second-workspace');
 fs.mkdirSync(secondRoot,{recursive:true});
 authorizeWorkspace(secondRoot);
 const second=prepareTask(engine,secondRoot,acceptance,'workspace-two-owner-2026');
 const secondWorkspaceId=engine.store.register(secondRoot);
 const plan=engine.verify({workspace:secondRoot,operation:'plan',criteria:acceptance,persist_plan:true,task_id:second.task.task_id});

 assert.notEqual(firstWorkspaceId,secondWorkspaceId);
 assert.throws(()=>engine.store.run(
  'INSERT INTO task_acceptance_plans(plan_id,task_id,workspace_id,linked_at) VALUES(?,?,?,?)',
  plan.plan_id,first.task.task_id,firstWorkspaceId,new Date().toISOString()
 ),/same-workspace task and plan/i);
}));
