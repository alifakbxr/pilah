import test from 'node:test';
import {Worker} from 'node:worker_threads';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Engine} from '../src/engine.mjs';
import {Store} from '../src/storage.mjs';
import {authorizeWorkspace} from '../src/security.mjs';
import {TOOLS,validateArgs} from '../src/tools.mjs';
import {adviseOrchestration} from '../src/orchestration-advisor.mjs';
import {classifyNativeToolFailure} from '../src/native-tool-recovery.mjs';
import {observeTaskToolEvent} from '../src/task-activity.mjs';

function fixture(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-ba-'));
 const env=Object.fromEntries(['HOME','USERPROFILE','PILAH_DATA_DIR','PLUGIN_DATA','PLUGIN_DATA'].map(k=>[k,process.env[k]]));
 const home=path.join(base,'home'),work=path.join(base,'app');
 fs.mkdirSync(home);fs.mkdirSync(path.join(work,'src'),{recursive:true});
 process.env.HOME=home;process.env.USERPROFILE=home;process.env.PILAH_DATA_DIR=path.join(base,'pilah-store');
 delete process.env.PLUGIN_DATA;delete process.env.PLUGIN_DATA;
 fs.writeFileSync(path.join(work,'package.json'),'{"name":"behavioral-regression"}');
 fs.writeFileSync(path.join(work,'src','checkin.js'),'export const allowSecondPrint = false;');
 authorizeWorkspace(work);
 const engine=new Engine();
 return {work,engine,close(){
  engine.close();
  for(const [k,v] of Object.entries(env))if(v===undefined)delete process.env[k];else process.env[k]=v;
  fs.rmSync(base,{force:true,recursive:true});
 }};
}

const visual={
 id:'wedding-planner-hover',description:'Footer aligns with referenced Figma node',
 given:'Dynamic vendor data is loaded',when:'User hovers delete at mobile viewport',
 then:'Delete remains visible and usable',evidence_type:'visual',
 viewport:'375x812',ui_state:'hover',reference:'figma-node-123',negative:true
};
const backend={
 id:'usherapp-second-scan',description:'No reprint after duplicate check-in',
 given:'Guest already checked in',when:'The same QR is scanned a second time',
 then:'No print job is created',evidence_type:'integration',negative:true
};
test('plan generates evidence-specific Given/When/Then matrix; missing viewport is rejected',()=>{
 const f=fixture();
 try{
  const result=f.engine.verify({workspace:f.work,operation:'plan',criteria:[visual,backend]});
  assert.equal(result.criteria.length,2);
  assert.equal(result.criteria[0].status,'not_tested');
  assert.equal(result.criteria[0].viewport,'375x812');
  assert.equal(result.completion.fully_verified,false);
  assert.equal(result.completion.counts.not_tested,2);
  assert.equal(result.completion.status,'not_tested');
  assert.throws(()=>f.engine.verify({workspace:f.work,operation:'plan',criteria:[{...visual,viewport:undefined}]}),/viewport/);
  assert.throws(()=>f.engine.verify({workspace:f.work,operation:'plan',criteria:[{...backend,given:''}]}),/given/);
  assert.throws(()=>f.engine.verify({workspace:f.work,operation:'plan',criteria:[visual,visual]}),/Duplicate/);
 }finally{f.close()}
});

test('false completion negative controls: build and backend testcase cannot prove Figma UI parity',()=>{
 const f=fixture();
 try{
  const revision=f.engine.context({workspace:f.work}).revision;
  fs.mkdirSync(path.join(f.work,'reports'));
  fs.writeFileSync(path.join(f.work,'reports','local.json'),JSON.stringify({
   format:'pilah-test-report-v1',completed:true,
   cases:[{name:'production build',state:'passed'},{name:'second QR checkin',state:'passed'}]
  }));
  const data=f.engine.verify({workspace:f.work,operation:'assess',criteria:[
   {...visual,artifact:'reports/local.json',test_name:'production build'},
   {...backend,artifact:'reports/local.json',test_name:'second QR checkin'},
   {id:'caseverity-navigation',given:'Panel open',when:'Navigation clicked',then:'Route loads',
    evidence_type:'browser',viewport:'desktop',ui_state:'active',reference:'UI spec'},
   {id:'print-device',given:'Printer connected',when:'QR scanned',then:'Only one printed',
    evidence_type:'hardware',blocked:true}
  ]});
  assert.equal(data.revision,revision);
  assert.equal(data.completion.fully_verified,false);
  assert.equal(data.completion.local_report_passes,1);
  assert.equal(data.completion.counts.inconclusive,1);
  assert.equal(data.completion.counts.not_tested,1);
  assert.equal(data.completion.counts.blocked,1);
  assert.equal(data.criteria[0].status,'inconclusive');
  assert.equal(data.criteria[1].status,'passed'); // named LOCAL integration assertion only
  assert.equal(data.criteria[2].status,'not_tested');
  assert.equal(data.criteria[3].status,'blocked');
  assert.equal(data.release_ready,false);
  assert.equal(data.semantic_requirements_proven,false);
  const wrong=f.engine.verify({workspace:f.work,operation:'assess',criteria:[
   {...backend,source_revision:'stale-before-change',artifact:'reports/local.json',test_name:'second QR checkin'}
  ]});
  assert.equal(wrong.criteria[0].status,'stale');
  assert.equal(wrong.completion.fully_verified,false);
 }finally{f.close()}
});

test('failing sibling testcase stops passing subset from masking suite failure',()=>{
 const f=fixture();
 try{
  fs.mkdirSync(path.join(f.work,'reports'));
  fs.writeFileSync(path.join(f.work,'reports','suite.json'),JSON.stringify({
   format:'pilah-test-report-v1',completed:true,
   cases:[{name:'second QR checkin',state:'passed'},{name:'refund doubles stock',state:'failed'}]
  }));
  const data=f.engine.verify({workspace:f.work,operation:'assess',criteria:[
   {...backend,artifact:'reports/suite.json',test_name:'second QR checkin'}
  ]});
  assert.equal(data.criteria[0].status,'failed');
  assert.equal(data.completion.fully_verified,false);
 }finally{f.close()}
});

test('task continuity: stable task identity, explicit handoff, optimistic checkpoint and bounded status',()=>{
 const f=fixture();
 try{
  const owner='owner-session-2026';
  const worker='worker-session-2026';
  const started=f.engine.evidence({workspace:f.work,operation:'task_start',task_summary:'Implement billing webhook',conversation_id:owner,
   status:'research',criteria:['Reject invalid signatures','Handle duplicate events']});
  assert.match(started.task_id,/^[a-f0-9]{32}$/);
  assert.equal(started.version,1);
  const handoff=f.engine.evidence({workspace:f.work,operation:'task_handoff',id:started.task_id,
   conversation_id:worker,parent_conversation_id:owner});
  assert.equal(handoff.linkage,'explicit');
  const saved=f.engine.evidence({workspace:f.work,operation:'task_checkpoint',id:started.task_id,
   v1:1,status:'implementation',completed:['Billing service reviewed'],pending_tests:['Duplicate webhook test'],
   decisions:['Verify signature before processing'],next_steps:['Implement signature verification']});
  assert.equal(saved.version,2);
  assert.equal(saved.verified,false);
  const status=f.engine.evidence({workspace:f.work,operation:'task_status',id:started.task_id});
  assert.equal(status.status,'found');
  assert.equal(status.task.latest_checkpoint.completed[0],'Billing service reviewed');
  assert.equal(status.task.agents.length,2);
  const retained=f.engine.evidence({workspace:f.work,operation:'task_checkpoint',id:started.task_id,v1:2});
  assert.equal(retained.version,3);
  const retainedStatus=f.engine.evidence({workspace:f.work,operation:'task_status',id:started.task_id});
  assert.deepEqual(retainedStatus.task.latest_checkpoint.completed,['Billing service reviewed']);
  assert.deepEqual(retainedStatus.task.latest_checkpoint.pending,['Duplicate webhook test']);
  assert.deepEqual(retainedStatus.task.latest_checkpoint.decisions,['Verify signature before processing']);
  assert.equal(retainedStatus.task.latest_checkpoint.next_action,'Implement signature verification');
  assert.throws(()=>f.engine.evidence({workspace:f.work,operation:'task_checkpoint',id:started.task_id,
   v1:1,completed:['Stale write']}),/version conflict/);
  assert.throws(()=>f.engine.evidence({workspace:f.work,operation:'task_checkpoint',id:started.task_id,
   v1:3,decisions:['api_key=THIS_IS_PRIVATE']}),/credential/);
  assert.throws(()=>f.engine.evidence({workspace:f.work,operation:'task_handoff',id:started.task_id,
   conversation_id:'other-session-2026',parent_conversation_id:'unknown-parent-2026'}),/Parent conversation/);
 }finally{f.close()}
});

test('task loop analysis detects repeated file reads and recurring errors from linked host events only',()=>{
 const f=fixture();
 try{
  const conversation='loop-owner-session-2026';
  const started=f.engine.evidence({workspace:f.work,operation:'task_start',
   task_summary:'Detect repeated work',conversation_id:conversation});
  const payload={conversationId:conversation,toolCall:{name:'read_file',args:{path:'src/checkin.js'}}};
  for(let i=0;i<3;i++)assert.equal(observeTaskToolEvent(f.engine.store,f.engine.store.register(f.work),f.work,payload).recorded,true);
  const status=f.engine.evidence({workspace:f.work,operation:'task_loop_check',id:started.task_id});
  assert.equal(status.status,'analyzed');
  assert.ok(status.findings.some(x=>x.type==='repeated_file_read'&&x.evidence_count===3));
  assert.equal(status.automatic_intervention,false);
  const checkpoint=f.engine.evidence({workspace:f.work,operation:'task_checkpoint',id:started.task_id,v1:1,completed:['Reviewed the repeated read signal']});
  assert.equal(checkpoint.version,2);
  const reset=f.engine.evidence({workspace:f.work,operation:'task_loop_check',id:started.task_id});
  assert.equal(reset.events_since_checkpoint,0);
  assert.equal(reset.findings.length,0);
  const failed={conversationId:conversation,toolCall:{name:'run_command',args:{CommandLine:'npm test'}},error:'Build failed password=DO_NOT_STORE'};
  for(let i=0;i<3;i++)observeTaskToolEvent(f.engine.store,f.engine.store.register(f.work),f.work,failed);
  const repeated=f.engine.evidence({workspace:f.work,operation:'task_loop_check',id:started.task_id});
  assert.ok(repeated.findings.some(x=>x.type==='repeated_error'&&x.evidence_count===3));
  assert.ok(repeated.findings.some(x=>x.type==='repeated_failing_command'&&x.evidence_count===3));
  const rows=f.engine.store.all('SELECT * FROM task_activity WHERE task_id=?',started.task_id);
  assert.equal(rows.length,6);
  assert.ok(rows.every(x=>!JSON.stringify(x).includes('DO_NOT_STORE')));
  assert.ok(rows.every(x=>!JSON.stringify(x).includes('npm test')));
  const unlinked=observeTaskToolEvent(f.engine.store,f.engine.store.register(f.work),f.work,
   {...payload,conversationId:'unlinked-session-2026'});
  assert.equal(unlinked.recorded,false);
 }finally{f.close()}
});

test('decision checkpoint retains pending tests, becomes stale on source change and refuses secrets',()=>{
 const f=fixture();
 try{
  const conv='conv-behavioral-2026';
  const saved=f.engine.evidence({workspace:f.work,operation:'save_checkpoint',conversation_id:conv,
   task_summary:'Repair guest check-in without reprinting',
   completed:['Changed the server QR handler; not independently tested'],
   next_steps:['Run physical printer test'],
   decisions:['Second scan must not print','Preserve original first-checkin behavior'],
   pending_tests:['All enabled','Selfie only','Verification only']
  });
  assert.equal(saved.status,'saved');
   assert.equal(saved.task_outcome,'partial');
  const current=f.engine.evidence({workspace:f.work,operation:'model_recovery',conversation_id:conv});
  assert.equal(current.checkpoint.source_revision_matches,true);
  assert.equal(current.checkpoint.decisions.length,2);
  assert.equal(current.checkpoint.pending_tests.length,3);
  assert.equal(current.checkpoint.verified,false);
   assert.equal(current.checkpoint.task_outcome,'partial');
  assert.throws(()=>f.engine.evidence({workspace:f.work,operation:'save_checkpoint',conversation_id:conv,
   task_summary:'password=supersecret'}),/credential/);
  fs.writeFileSync(path.join(f.work,'src','checkin.js'),'export const allowSecondPrint = true;');
  const stale=f.engine.evidence({workspace:f.work,operation:'model_recovery',conversation_id:conv});
  assert.equal(stale.checkpoint.source_freshness,'stale');
   assert.equal(stale.checkpoint.task_outcome,'stale');
  assert.equal(stale.checkpoint.source_revision_matches,false);
 }finally{f.close()}
});

test('native tool recovery is guidance only, does not echo secrets or blind retry',()=>{
 const cases=[
  ['-32602 missing pageId','invalid_arguments'],
  ['Execution context was destroyed','context_lost'],
  ['Chrome DevTools timeout','timeout'],
  ['403 permission denied','permission_denied'],
  ['ENOENT no such file','missing_file'],
  ['old string not found in file','edit_conflict']
 ];
 for(const [error_hint,category] of cases){
  const result=classifyNativeToolFailure({error_hint:error_hint+' password=THIS_IS_PRIVATE',tool_family:'browser',retry_count:3});
  assert.equal(result.category,category);
  assert.equal(result.retry_same_input,false);
  assert.equal(result.automatic_execution,false);
  assert.ok(result.escalation);
  assert.ok(!JSON.stringify(result).includes('THIS_IS_PRIVATE'));
 }
 assert.throws(()=>classifyNativeToolFailure({error_hint:'x'.repeat(500)}),/bounded/);
});

test('teamwork only suggested for explicitly independent file ownership with user approval',()=>{
 const base={tier:'pro',available_commands:['/swarm','/teamwork'],
  workstreams:['backend','frontend'],dependencies:'low',long_horizon:true,milestones:3};
 assert.equal(adviseOrchestration(base).recommended,'single-agent');
 assert.equal(adviseOrchestration({...base,file_ownership:'shared'}).recommended,'single-agent');
 assert.equal(adviseOrchestration({...base,file_ownership:'independent'}).recommended,'/teamwork');
 assert.equal(adviseOrchestration({...base,file_ownership:'independent',dependencies:'high'}).recommended,'single-agent');
 assert.equal(adviseOrchestration({...base,file_ownership:'independent'}).automatic_worker_launch,false);
});

test('four-tool contract accepts typed scenarios and remains bounded',()=>{
 const tools=TOOLS.map(x=>x.name);
 assert.deepEqual(tools,['pilah_context','pilah_impact','pilah_verify','pilah_evidence']);
 assert.doesNotThrow(()=>validateArgs('pilah_verify',{workspace:'/tmp/not-authorized',operation:'plan',criteria:[visual]}));
 assert.doesNotThrow(()=>validateArgs('pilah_evidence',{workspace:'/tmp/not-authorized',operation:'tool_recovery',tool_family:'browser',error_hint:'context destroyed',retry_count:2}));
 assert.throws(()=>validateArgs('pilah_evidence',{workspace:'/tmp',operation:'tool_recovery',error_hint:'x'.repeat(500)}),/too long/i);
});


test('task schema upgrades an existing database without losing legacy recovery checkpoints',()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-task-migration-'));
 const work=path.join(base,'workspace');
 const db=path.join(base,'store');
 fs.mkdirSync(work);
 let store=new Store(db);
 const workspaceId=store.register(work);
 store.run('INSERT INTO recovery_checkpoints(workspace_id,conversation_id,revision_id,task_summary,completed_json,next_steps_json,decisions_json,pending_tests_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
  workspaceId,'legacy-session-2026',null,'Legacy task summary','["done"]','["next"]','["decision"]','["test"]',new Date().toISOString(),new Date().toISOString());
 store.run('DROP TABLE task_agents');
 store.run('DROP TABLE task_checkpoints');
 store.run('DROP TABLE tasks');
 store.close();
 store=new Store(db);
 try{
  assert.equal(store.get('SELECT task_summary FROM recovery_checkpoints WHERE conversation_id=?','legacy-session-2026').task_summary,'Legacy task summary');
  assert.equal(store.get("SELECT name FROM sqlite_master WHERE type='table' AND name='tasks'").name,'tasks');
  assert.equal(store.get("SELECT name FROM sqlite_master WHERE type='table' AND name='task_agents'").name,'task_agents');
  assert.equal(store.get("SELECT name FROM sqlite_master WHERE type='table' AND name='task_checkpoints'").name,'task_checkpoints');
 }finally{store.close();fs.rmSync(base,{recursive:true,force:true})}
});

test('task records are workspace-isolated and cascade on workspace deletion',()=>{
 const f=fixture();
 try{
  const started=f.engine.evidence({workspace:f.work,operation:'task_start',
   task_summary:'Workspace-bound task',conversation_id:'isolated-owner-2026'});
  const other=path.join(path.dirname(f.work),'other-app');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other,'package.json'),'{"name":"other-workspace"}');
  authorizeWorkspace(other);
  const isolated=f.engine.evidence({workspace:other,operation:'task_status',id:started.task_id});
  assert.equal(isolated.status,'not_found');
  const workspaceId=f.engine.store.register(f.work);
  f.engine.store.run('DELETE FROM revisions WHERE workspace_id=?',workspaceId);
  f.engine.store.run('DELETE FROM workspaces WHERE id=?',workspaceId);
  assert.equal(f.engine.store.get('SELECT COUNT(*) AS n FROM tasks WHERE id=?',started.task_id).n,0);
  assert.equal(f.engine.store.get('SELECT COUNT(*) AS n FROM task_agents WHERE conversation_id=?','isolated-owner-2026').n,0);
  assert.equal(f.engine.store.get('SELECT COUNT(*) AS n FROM task_checkpoints WHERE task_id=?',started.task_id).n,0);
 }finally{f.close()}
});


test('optimistic task checkpoints serialize concurrent writes from independent SQLite connections',async()=>{
 const f=fixture();
 const workers=[];
 try{
  const started=f.engine.evidence({workspace:f.work,operation:'task_start',task_summary:'Concurrent checkpoint test'});
  const workspaceId=f.engine.store.register(f.work);
  const workerSource=`
   const {parentPort,workerData}=require('node:worker_threads');
   (async()=>{
    const {Store}=await import(workerData.storageUrl);
    const {checkpointTask}=await import(workerData.taskUrl);
    const store=new Store(workerData.db);
    parentPort.postMessage({ready:true});
    parentPort.once('message',()=>{
     try{
      const result=checkpointTask(store,workerData.workspaceId,{
       taskId:workerData.taskId,expectedVersion:1,sourceRevision:'concurrency-test',
       completed:[workerData.label]
      });
      parentPort.postMessage({ok:true,version:result.version});
     }catch(error){parentPort.postMessage({ok:false,error:error.message})}
     finally{store.close()}
    });
   })().catch(error=>parentPort.postMessage({fatal:error.message}));
  `;
  const workerData={
   db:f.engine.store.base,workspaceId,taskId:started.task_id,
   storageUrl:new URL('../src/storage.mjs',import.meta.url).href,
   taskUrl:new URL('../src/task-continuity.mjs',import.meta.url).href
  };
  for(const label of ['worker-A','worker-B']){
   const worker=new Worker(workerSource,{eval:true,workerData:{...workerData,label}});
   workers.push(worker);
   const ready=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error(`Worker ${workerData.label} did not become ready within 15 seconds`)),15000);
    worker.once('message',message=>{clearTimeout(timer);if(message.fatal)reject(new Error(message.fatal));else resolve(message)});
    worker.once('error',reject);
   });
   assert.equal(ready.ready,true);
  }
  const results=workers.map(worker=>new Promise((resolve,reject)=>{
   worker.once('message',resolve);
   worker.once('error',reject);
  }));
  for(const worker of workers)worker.postMessage('go');
  const outcomes=await Promise.all(results);
  assert.equal(outcomes.filter(x=>x.ok).length,1);
  assert.equal(outcomes.filter(x=>!x.ok&&/version conflict/.test(x.error)).length,1);
  const status=f.engine.evidence({workspace:f.work,operation:'task_status',id:started.task_id});
  assert.equal(status.task.version,2);
 }finally{
  await Promise.all(workers.map(worker=>worker.terminate().catch(()=>{})));
  f.close();
 }
});


test('incremental task context captures selected files and direct imports, then checks only that bounded snapshot',()=>{
 const f=fixture();
 try{
  fs.writeFileSync(path.join(f.work,'src','service.js'),'export const charge = (amount) => amount;');
  fs.writeFileSync(path.join(f.work,'src','checkin.js'),"import {charge} from './service.js'; export const run = () => charge(1);");
  const started=f.engine.evidence({workspace:f.work,operation:'task_start',task_summary:'Incremental context recovery'});
  const captured=f.engine.evidence({workspace:f.work,operation:'task_context_capture',
   id:started.task_id,v1:1,paths:['src/checkin.js']});
  assert.equal(captured.version,2);
  assert.equal(captured.selected_files,1);
  assert.equal(captured.dependency_files,1);
  assert.equal(captured.captured_files,2);
  const progressed=f.engine.evidence({workspace:f.work,operation:'task_checkpoint',id:started.task_id,v1:2,completed:['Reviewed captured service']});
  assert.equal(progressed.version,3);
  const unchanged=f.engine.evidence({workspace:f.work,operation:'task_context_restore',id:started.task_id});
  assert.equal(unchanged.captured_files_unchanged,true);
  assert.equal(unchanged.checked_files,2);
  assert.equal(unchanged.version,3);
  assert.equal(unchanged.checkpoint_sequence,captured.sequence);
  assert.match(unchanged.revision_note,/not a workspace-wide freshness proof/);
  fs.writeFileSync(path.join(f.work,'src','unrelated.js'),'export const unrelated = true;');
  const stillReusable=f.engine.evidence({workspace:f.work,operation:'task_context_restore',id:started.task_id});
  assert.equal(stillReusable.captured_files_unchanged,true);
  assert.equal(stillReusable.checked_files,2);
  fs.writeFileSync(path.join(f.work,'src','service.js'),'export const charge = (amount) => amount * 2;');
  const invalidated=f.engine.evidence({workspace:f.work,operation:'task_context_restore',id:started.task_id});
  assert.equal(invalidated.captured_files_unchanged,false);
  assert.deepEqual(invalidated.reread_paths,['src/service.js']);
  assert.equal(invalidated.requires_reread,true);
 }finally{f.close()}
});
