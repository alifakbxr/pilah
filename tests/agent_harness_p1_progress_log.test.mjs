import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../src/storage.mjs';
import {Database} from '../src/sqlite-compat.mjs';
import {startTask,checkpointTask,getTask} from '../src/task-continuity.mjs';

function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-agent-harness-v3-'));
 const workspace=path.join(root,'workspace');
 const data=path.join(root,'data');
 fs.mkdirSync(workspace,{recursive:true});
 return {root,workspace,data};
}
const canonical={
 done_so_far:'Implemented the bounded task checkpoint contract.',
 still_broken:'Cross-tenant regression test remains pending.',
 next_step:'Run the named regression after fixing the query boundary.',
 remember_next_time:'Keep tenant identity explicit across repository calls.'
};

test('canonical progress log is validated, persisted and returned without remapping legacy fields',()=>{
 const f=fixture();let store;
 try{
  store=new Store(f.data);
  const workspaceId=store.register(f.workspace);
  const task=startTask(store,workspaceId,{goal:'Implement task progress log'});
  const saved=checkpointTask(store,workspaceId,{taskId:task.task_id,expectedVersion:1,sourceRevision:'rev-a',
   completed:['Implemented checkpoint persistence'],pending:['Run regression'],decisions:['Keep old fields unchanged'],
   nextAction:'Run regression',progressLog:canonical});
  assert.equal(saved.progress_log_source,'canonical');
  assert.deepEqual(saved.progress_log,canonical);
  assert.equal(saved.progress_log_summary.split('\\n').length,4);
  const latest=getTask(store,workspaceId,{taskId:task.task_id}).task.latest_checkpoint;
  assert.deepEqual(latest.progress_log,canonical);
  assert.equal(latest.progress_log_summary.split('\\n').length,4);
  assert.equal(latest.progress_log_source,'canonical');
  assert.deepEqual(latest.completed,['Implemented checkpoint persistence']);
  assert.deepEqual(latest.pending,['Run regression']);
  assert.deepEqual(latest.decisions,['Keep old fields unchanged']);

  assert.throws(()=>checkpointTask(store,workspaceId,{taskId:task.task_id,expectedVersion:1,progressLog:{...canonical,next_step:'stale write'}}),/version conflict/i);
  assert.deepEqual(getTask(store,workspaceId,{taskId:task.task_id}).task.latest_checkpoint.progress_log,canonical);

  const legacy=checkpointTask(store,workspaceId,{taskId:task.task_id,expectedVersion:2,sourceRevision:'rev-a',completed:['Legacy client update']});
  assert.equal(legacy.progress_log,null);
  assert.equal(legacy.progress_log_source,'legacy_fields_only');
  const latestLegacy=getTask(store,workspaceId,{taskId:task.task_id}).task.latest_checkpoint;
  assert.equal(latestLegacy.progress_log,null);
  assert.equal(latestLegacy.progress_log_source,'legacy_fields_only');
  assert.deepEqual(latestLegacy.completed,['Legacy client update']);
 }finally{
  store?.close();
  fs.rmSync(f.root,{recursive:true,force:true});
 }
});

test('progress log rejects missing, extra, multiline, oversized and credential-bearing values',()=>{
 const f=fixture();let store;
 try{
  store=new Store(f.data);
  const workspaceId=store.register(f.workspace);
  const task=startTask(store,workspaceId,{goal:'Validate progress log'});
  const invalid=[
   {...canonical,remember_next_time:undefined},
   {...canonical,unexpected:'not allowed'},
   {...canonical,next_step:'line one\nline two'},
   {...canonical,next_step:'x'.repeat(241)},
   {...canonical,still_broken:'api_key=ghp_12345678901234567890'}
  ];
  for(const progressLog of invalid){
   assert.throws(()=>checkpointTask(store,workspaceId,{taskId:task.task_id,expectedVersion:1,progressLog}));
  }
  assert.equal(getTask(store,workspaceId,{taskId:task.task_id}).task.latest_checkpoint.progress_log,null);
 }finally{
  store?.close();
  fs.rmSync(f.root,{recursive:true,force:true});
 }
});

test('schema v2 populated store upgrades transactionally to v3 and v3 reopen is idempotent',()=>{
 const f=fixture();let store;
 try{
  store=new Store(f.data);
  const workspaceId=store.register(f.workspace);
  const task=startTask(store,workspaceId,{goal:'Preserve legacy task state'});
  checkpointTask(store,workspaceId,{taskId:task.task_id,expectedVersion:1,completed:['legacy completed note'],pending:['legacy pending test'],decisions:['legacy decision']});
  store.close();store=null;

  const db=new Database(path.join(f.data,'pilah.sqlite'));
  try{
   db.exec('DROP TABLE task_reviews; DROP TABLE task_verification_links;');
   db.exec('ALTER TABLE task_checkpoints DROP COLUMN progress_log_json;');
   db.prepare("UPDATE meta SET value='2' WHERE key='schema_version'").run();
   db.exec('PRAGMA user_version=2');
  }finally{db.close()}

  store=new Store(f.data);
  assert.equal(store.get("SELECT value FROM meta WHERE key='schema_version'").value,'3');
  assert.equal(store.get('PRAGMA user_version').user_version,3);
  assert.ok(store.get("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='task_reviews'"));
  assert.ok(store.get("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='task_verification_links'"));
  assert.ok(store.get("SELECT 1 AS found FROM pragma_table_info('task_checkpoints') WHERE name='progress_log_json'"));
  const migrated=getTask(store,workspaceId,{taskId:task.task_id}).task.latest_checkpoint;
  assert.equal(migrated.progress_log,null);
  assert.equal(migrated.progress_log_source,'legacy_fields_only');
  assert.deepEqual(migrated.completed,['legacy completed note']);
  assert.deepEqual(migrated.pending,['legacy pending test']);
  assert.deepEqual(migrated.decisions,['legacy decision']);
  assert.ok(store.get("SELECT 1 AS found FROM sqlite_master WHERE type='trigger' AND name='task_reviews_no_update'"));
  store.run("INSERT INTO acceptance_plans(id,workspace_id,revision_id,manifest_sha,criteria_json,created_at) VALUES(?,?,?,?,?,?)",
   'apl-test-plan-0001',workspaceId,'rev-a','manifest-sha','[{"id":"criterion-1"}]',new Date().toISOString());
  store.run("INSERT INTO task_reviews(id,workspace_id,task_id,task_version,checkpoint_sequence,plan_id,source_revision,review_context_sha,verdict,criteria_json,findings_json,manual_checks_json,surgical_scope_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   'review-test-0001',workspaceId,task.task_id,2,2,'apl-test-plan-0001','rev-a','context-sha','inconclusive','[]','[]','[]','{}',new Date().toISOString());
  assert.throws(()=>store.run("UPDATE task_reviews SET verdict='pass' WHERE id='review-test-0001'"),/append-only/i);
  store.close();store=null;

  store=new Store(f.data);
  assert.equal(store.get("SELECT value FROM meta WHERE key='schema_version'").value,'3');
  assert.equal(getTask(store,workspaceId,{taskId:task.task_id}).task.latest_checkpoint.progress_log,null);
 }finally{
  store?.close();
  fs.rmSync(f.root,{recursive:true,force:true});
 }
});

test('empty schema v2 store upgrades to a complete schema v3',()=>{
 const f=fixture();let store;
 try{
  fs.mkdirSync(f.data,{recursive:true});
  const db=new Database(path.join(f.data,'pilah.sqlite'));
  try{
   db.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
   db.prepare("INSERT INTO meta(key,value) VALUES('schema_version','2')").run();
   db.exec('PRAGMA user_version=2');
  }finally{db.close()}
  store=new Store(f.data);
  assert.equal(store.get("SELECT value FROM meta WHERE key='schema_version'").value,'3');
  for(const table of ['tasks','task_checkpoints','task_reviews','task_verification_links','acceptance_plans']){
   assert.ok(store.get("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?",table),table+' must exist after upgrade');
  }
  assert.equal(store.get('PRAGMA user_version').user_version,3);
 }finally{
  store?.close();
  fs.rmSync(f.root,{recursive:true,force:true});
 }
});
