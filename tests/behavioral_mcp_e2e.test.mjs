import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Real JSON-RPC/stdio process E2E with an ephemeral on-disk workspace+SQLite.
// This is NOT a real installed Antigravity browser/hardware or STOCKROOM E2E.
function start(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-behavioral-mcp-'));
 const work=path.join(base,'project'),home=path.join(base,'home');
 fs.mkdirSync(home);fs.mkdirSync(path.join(work,'src'),{recursive:true});
 fs.writeFileSync(path.join(work,'package.json'),'{"name":"behavioral-e2e"}');
 fs.writeFileSync(path.join(work,'src','checkin.js'),'export function shouldPrint(isRepeat){return !isRepeat}');
 const child=spawn(process.execPath,['src/mcp.mjs'],{
  cwd:path.resolve('.'),
  env:{...process.env,HOME:home,USERPROFILE:home,PILAH_DATA_DIR:path.join(base,'db'),
   A2A_LEGACY_TOOL_ALIASES:'1',PLUGIN_DATA:''},
  stdio:['pipe','pipe','pipe']
 });
 let id=0;const pending=new Map(),errors=[];
 createInterface({input:child.stdout}).on('line',line=>{
   try{const obj=JSON.parse(line);const p=pending.get(obj.id);if(p){pending.delete(obj.id);p.resolve(obj)}}catch(e){errors.push(String(e))}
 });
 child.stderr.on('data',buffer=>{if(errors.length<5)errors.push(String(buffer).slice(0,400))});
 function request(method,params={}){
  return new Promise((resolve,reject)=>{
   const next=++id;
   pending.set(next,{resolve,reject});
   child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:next,method,params})+'\n',err=>{
    if(err){pending.delete(next);reject(err)}
   });
  });
 }
 const call=async(name,args)=>{
  const response=await request('tools/call',{name,arguments:args});
  assert.ok(response.result,'No response: '+JSON.stringify(response.error||errors).slice(0,250));
  return {isError:response.result.isError,body:JSON.parse(response.result.content[0].text)};
 };
 const close=async()=>{
  try{child.stdin.end()}catch{}
  try{child.kill()}catch{}
  await new Promise(resolve=>{
   if(child.exitCode!==null)return resolve();
   child.once('close',resolve);
   setTimeout(resolve,750).unref();
  });
  fs.rmSync(base,{recursive:true,force:true});
 };
 return {base,home,work,request,call,close};
}
test('real MCP stdio: deny untrusted, plan, reject false UI PASS, checkpoint/recovery, stale source',async()=>{
 const io=start();
 try{
  const initialization=await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  assert.equal(initialization.result.serverInfo.name,'pilah');
  const tools=await io.request('tools/list');
  assert.deepEqual(tools.result.tools.map(x=>x.name),['pilah_context','pilah_impact','pilah_verify','pilah_evidence']);
  const denied=await io.call('pilah_context',{workspace:io.work,action:'inspect'});
  assert.equal(denied.isError,true);

  const allowDir=path.join(io.home,'.config','pilah');
  fs.mkdirSync(allowDir,{recursive:true});
  fs.writeFileSync(path.join(allowDir,'allowed-workspaces.json'),JSON.stringify({
   version:1,allowed:[fs.realpathSync(io.work)]
  }));
  const valid=await io.call('pilah_context',{workspace:io.work,action:'inspect'});
  assert.equal(valid.isError,false);
  const revision=valid.body.revision;
  const acceptance={
   id:'UsherApp-double-checkin',
   given:'A guest has checked in already',
   when:'The same QR is scanned again',
   then:'No second print job is produced',
   evidence_type:'browser',reference:'user-defined scan flow',
   viewport:'desktop-with-printer',ui_state:'second-checkin',negative:true
  };
  const plan=await io.call('pilah_verify',{workspace:io.work,operation:'plan',criteria:[acceptance]});
  assert.equal(plan.isError,false);
  assert.equal(plan.body.completion.fully_verified,false);
  assert.equal(plan.body.completion.counts.not_tested,1);

  fs.mkdirSync(path.join(io.work,'reports'));
  fs.writeFileSync(path.join(io.work,'reports','suite.json'),JSON.stringify({
   format:'pilah-test-report-v1',completed:true,cases:[{name:'build succeeded',state:'passed'}]
  }));
  const assessed=await io.call('pilah_verify',{workspace:io.work,operation:'assess',
   criteria:[{...acceptance,artifact:'reports/suite.json',test_name:'build succeeded'}]});
  assert.equal(assessed.isError,false);
  assert.equal(assessed.body.completion.fully_verified,false);
  assert.equal(assessed.body.criteria[0].status,'inconclusive');
  assert.equal(assessed.body.release_ready,false);
  assert.equal(assessed.body.revision,revision);

  const conv='test-user-session-2026';
  const checkpoint=await io.call('pilah_evidence',{workspace:io.work,operation:'save_checkpoint',
   conversation_id:conv,task_summary:'Fix duplicate print',
   completed:['Updated backend handler'],
   next_steps:['Run physical device test'],
   decisions:['Second scan never reprints'],
   pending_tests:['Selfie only','Verification only']});
  assert.equal(checkpoint.isError,false);
  assert.equal(checkpoint.body.status,'saved');
  const restore=await io.call('pilah_evidence',{workspace:io.work,operation:'model_recovery',conversation_id:conv});
  assert.equal(restore.body.checkpoint.source_revision_matches,true);
  assert.equal(restore.body.checkpoint.pending_tests.length,2);
  assert.equal(restore.body.checkpoint.verified,false);
  const recovery=await io.call('pilah_evidence',{workspace:io.work,operation:'tool_recovery',
   tool_family:'browser',retry_count:3,error_hint:'Execution context was destroyed, token=THIS_IS_PRIVATE'});
  assert.equal(recovery.isError,false);
  assert.equal(recovery.body.category,'context_lost');
  assert.equal(recovery.body.retry_same_input,false);
  assert.equal(JSON.stringify(recovery.body).includes('THIS_IS_PRIVATE'),false);

  const bad=await io.call('pilah_evidence',{workspace:io.work,operation:'save_checkpoint',
   conversation_id:conv,task_summary:'password=THIS_IS_PRIVATE'});
  assert.equal(bad.isError,true);
  assert.equal(JSON.stringify(bad.body).includes('THIS_IS_PRIVATE'),false);

  fs.writeFileSync(path.join(io.work,'src','checkin.js'),'export function shouldPrint(isRepeat){return true}');
  const stale=await io.call('pilah_evidence',{workspace:io.work,operation:'model_recovery',conversation_id:conv});
  assert.equal(stale.isError,false);
  assert.equal(stale.body.checkpoint.source_freshness,'stale');
  assert.equal(stale.body.checkpoint.source_revision_matches,false);
  const inputError=await io.call('pilah_verify',{workspace:io.work,operation:'plan',criteria:[{...acceptance,foo:'invalid'}]});
  assert.equal(inputError.isError,true);
  assert.equal(inputError.body.code,'invalid_tool_arguments');
 }finally{await io.close()}
});

test('re-audit real MCP stdio: immutable acceptance coverage, permission precedence and failed native tool provenance',async()=>{
 const io=start();
 try{
  const initialized=await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  assert.equal(initialized.result.serverInfo.name,'pilah');
  const allowDir=path.join(io.home,'.config','pilah');
  fs.mkdirSync(allowDir,{recursive:true});
  fs.writeFileSync(path.join(allowDir,'allowed-workspaces.json'),
   JSON.stringify({version:1,allowed:[fs.realpathSync(io.work)]}));
  const scenarios=[
   {id:'native-checkin',given:'Guest already checked in',when:'Same QR is scanned',
    then:'The server rejects a second print',evidence_type:'integration'},
   {id:'figma-hover',given:'Vendor data loaded',when:'Delete button hovered',
    then:'Button visible at small viewport',evidence_type:'visual',
    viewport:'375x812',ui_state:'hover',reference:'Figma node'}
  ];
  const plan=await io.call('pilah_verify',{workspace:io.work,operation:'plan',
    persist_plan:true,criteria:scenarios});
  assert.equal(plan.isError,false);
  assert.equal(plan.body.scope_bound,true);
  assert.match(plan.body.plan_id,/^apl-/);
  const reportDir=path.join(io.work,'reports');
  fs.mkdirSync(reportDir,{recursive:true});
  const report='reports/suite.json';
  fs.writeFileSync(path.join(io.work,report),JSON.stringify({
    format:'pilah-test-report-v1',completed:true,cases:[{name:'named backend assertion',state:'passed'}]}));
  const result=await io.call('pilah_verify',{workspace:io.work,operation:'assess',
    plan_id:plan.body.plan_id,
    criteria:[{id:'native-checkin',artifact:report,test_name:'named backend assertion'}]});
  assert.equal(result.isError,false);
  assert.equal(result.body.scope_bound,true);
  assert.equal(result.body.completion.total,2);
  assert.equal(result.body.completion.counts.passed,1);
  assert.equal(result.body.completion.counts.not_tested,1);
  assert.equal(result.body.completion.fully_verified,false);
  const denied=await io.call('pilah_verify',{workspace:io.work,operation:'assess',
   plan_id:plan.body.plan_id,
   criteria:[{id:'native-checkin',evidence_type:'browser',artifact:report,test_name:'named backend assertion'}]});
  assert.equal(denied.isError,true);
  const permission=await io.call('pilah_evidence',{workspace:io.work,operation:'tool_recovery',
    error_hint:'pageId 14 returned 403 Permission denied',tool_family:'browser',error_class:'invalid_arguments'});
  assert.equal(permission.isError,false);
  assert.equal(permission.body.category,'permission_denied');
  assert.equal(permission.body.requires_user_approval,true);
  assert.equal(permission.body.automatic_execution,false);

  const commandEnv={...process.env,HOME:io.home,USERPROFILE:io.home,PILAH_DATA_DIR:path.join(io.base,'db')};
  const hookPayload={hookEventName:'PostToolUse',conversationId:'reaudit-mcp-e2e',workspacePaths:[io.work],
    toolCall:{name:'run_command',args:{CommandLine:'npm test',Cwd:io.work}},exitCode:1};
  const hooked=spawnSync(process.execPath,['scripts/hook.mjs'],{
   cwd:path.resolve('.'),input:JSON.stringify(hookPayload),env:commandEnv,encoding:'utf8',timeout:15000});
  assert.equal(hooked.status,0,hooked.stderr);
  const observed=JSON.parse(fs.readFileSync(path.join(io.base,'db','last-test-run.json'),'utf8'));
  assert.equal(observed.exit_status,'failed');
  assert.equal(observed.succeeded,false);
  assert.deepEqual(observed.report_hashes,{});

  fs.writeFileSync(path.join(io.work,'src','checkin.js'),'export function shouldPrint(isRepeat){return true}');
  const stale=await io.call('pilah_verify',{workspace:io.work,operation:'assess',
    plan_id:plan.body.plan_id,criteria:[]});
  assert.equal(stale.isError,false);
  assert.equal(stale.body.completion.counts.stale,2);
  assert.equal(stale.body.completion.fully_verified,false);
  const reissued=await io.call('pilah_verify',{workspace:io.work,operation:'plan',
    plan_id:plan.body.plan_id,persist_plan:true,criteria:[]});
  assert.equal(reissued.isError,false);
  assert.notEqual(reissued.body.plan_id,plan.body.plan_id);
  assert.equal(reissued.body.reissued_from,plan.body.plan_id);
  assert.equal(reissued.body.completion.counts.not_tested,2);
 }finally{await io.close()}
});


test('adaptive RCA through real MCP stdio: consent, competing causes, strict evidence and stale state',async()=>{
 const io=start();
 try{
  const init=await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  assert.equal(init.result.serverInfo.name,'pilah');
  const tools=await io.request('tools/list');
  assert.equal(tools.result.tools.length,4);
  const folder=path.join(io.home,'.config','pilah');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'allowed-workspaces.json'),JSON.stringify({
   version:1,allowed:[fs.realpathSync(io.work)]
  }));
  const failedConsent=await io.call('pilah_evidence',{workspace:io.work,operation:'record_incident',
   title:'Double-print observed after second QR scan'});
  assert.equal(failedConsent.isError,true);
  const report='reports/rca-synthetic.json';
  fs.mkdirSync(path.join(io.work,'reports'),{recursive:true});
  fs.writeFileSync(path.join(io.work,report),JSON.stringify({
   format:'pilah-test-report-v1',completed:true,
   cases:[{name:'repeated QR print guard',state:'passed'}]
  }));
  const check={id:'qr-guard',given:'Guest has checked in',
   when:'Same QR code is scanned again',then:'Only the first scan causes printing',
   evidence_type:'integration',negative:true,artifact:report,test_name:'repeated QR print guard'};
  const verification=await io.call('pilah_verify',{workspace:io.work,operation:'assess',criteria:[check]});
  assert.equal(verification.isError,false);
  assert.equal(verification.body.criteria[0].status,'passed');
  const evidence=verification.body.criteria[0].evidence_id;
  const inc=await io.call('pilah_evidence',{workspace:io.work,operation:'record_incident',
   title:'Second QR scan prints twice',root_cause:'Maybe frontend sends duplicate events',
   paths:['src/checkin.js'],persist_rca:true,evidence_ids:[evidence]});
  assert.equal(inc.isError,false);
  assert.equal(inc.body.root_cause_verified,false);
  assert.equal(inc.body.state,'investigating');
  assert.ok(inc.body.warning);
  const hypArgs={workspace:io.work,operation:'add_hypothesis',persist_rca:true,
   incident_id:inc.body.id,hypothesis:'The UI handler submits check-in twice for the same guest',
   experiment:'Disable the UI event then compare backend print invocations',
   predicted_observation:'The duplicate print stops when the UI event is disabled',
   disconfirming_test:'Observe two queue print events with the UI event disabled',
   expected_criterion_id:'qr-guard'};
  const hypothesis=await io.call('pilah_evidence',hypArgs);
  assert.equal(hypothesis.isError,false);
  assert.equal(hypothesis.body.status,'untested');
  const alternative=await io.call('pilah_evidence',{...hypArgs,
   parent_hypothesis_id:hypothesis.body.id,
   hypothesis:'Backend print queue retries an already completed check-in'});
  assert.equal(alternative.body.why_depth,2);
  const unsupported=await io.call('pilah_evidence',{workspace:io.work,operation:'assess_hypothesis',
   hypothesis_id:hypothesis.body.id,persist_rca:true,experiment_outcome:'supports',
   observation:'Observed duplicate print with UI handler enabled',evidence_ids:[]});
  assert.equal(unsupported.isError,true);
  const supported=await io.call('pilah_evidence',{workspace:io.work,operation:'assess_hypothesis',
   hypothesis_id:hypothesis.body.id,persist_rca:true,experiment_outcome:'supports',
   observation:'Named backend assertion was observed while toggling the handler',
   evidence_ids:[evidence]});
  assert.equal(supported.isError,false);
  assert.equal(supported.body.status,'locally_supported');
  assert.equal(supported.body.root_cause_verified,false);
  const list=await io.call('pilah_evidence',{workspace:io.work,operation:'hypotheses',
   incident_id:inc.body.id});
  assert.equal(list.body.items.length,2);
  assert.ok(list.body.items.some(x=>x.status==='locally_supported'));
  fs.writeFileSync(path.join(io.work,'src','checkin.js'),'export function shouldPrint(isRepeat){return true}');
  const stale=await io.call('pilah_evidence',{workspace:io.work,operation:'hypotheses',
   incident_id:inc.body.id});
  assert.equal(stale.body.items.find(x=>x.id===hypothesis.body.id).status,'stale');
  const wrong=await io.call('pilah_evidence',{workspace:io.work,operation:'assess_hypothesis',
   hypothesis_id:hypothesis.body.id,persist_rca:true,experiment_outcome:'refutes',
   observation:'Old test no longer applies after changing source',evidence_ids:[evidence]});
  assert.equal(wrong.isError,true);
 }finally{await io.close()}
});


test('task continuity through real MCP stdio: schema, explicit handoff, durable checkpoint and version conflict',async()=>{
 const io=start();
 try{
  await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  const allowed=path.join(io.home,'.config','pilah');
  fs.mkdirSync(allowed,{recursive:true});
  fs.writeFileSync(path.join(allowed,'allowed-workspaces.json'),JSON.stringify({
   version:1,allowed:[fs.realpathSync(io.work)]
  }));
  const owner='mcp-owner-session-2026';
  const worker='mcp-worker-session-2026';
  const reviewer='mcp-reviewer-session-2026';
  const started=await io.call('pilah_evidence',{workspace:io.work,operation:'task_start',
   task_summary:'Implement webhook idempotency',conversation_id:owner,
   status:'research',criteria:['Reject invalid signatures','Ignore duplicate event IDs']});
  assert.equal(started.isError,false);
  assert.equal(started.body.version,1);
  const linked=await io.call('pilah_evidence',{workspace:io.work,operation:'task_handoff',
   id:started.body.task_id,conversation_id:worker,parent_conversation_id:owner});
  assert.equal(linked.isError,false);
  assert.equal(linked.body.linkage,'explicit');
  const reviewerLink=await io.call('pilah_evidence',{workspace:io.work,operation:'task_handoff',
   id:started.body.task_id,conversation_id:reviewer,parent_conversation_id:owner,role:'reviewer'});
  assert.equal(reviewerLink.isError,false);
  assert.equal(reviewerLink.body.role,'reviewer');
  const checkpoint=await io.call('pilah_evidence',{workspace:io.work,operation:'task_checkpoint',
   id:started.body.task_id,v1:1,status:'implementation',
   completed:['Signature verification added'],pending_tests:['Duplicate delivery test'],
   decisions:['Persist event ID before side effects'],next_steps:['Add database uniqueness constraint'],
   progress_log:{done_so_far:'Signature verification added.',still_broken:'Duplicate delivery test is pending.',
    next_step:'Add the event ID uniqueness constraint.',remember_next_time:'Persist event identity before side effects.'}});
  assert.equal(checkpoint.isError,false);
  assert.equal(checkpoint.body.version,2);
  assert.equal(checkpoint.body.progress_log_source,'canonical');
  assert.equal(checkpoint.body.progress_log_summary.split('\\n').length,4);
  const status=await io.call('pilah_evidence',{workspace:io.work,operation:'task_status',id:started.body.task_id});
  assert.equal(status.isError,false);
  assert.equal(status.body.task.latest_checkpoint.completed[0],'Signature verification added');
  assert.equal(status.body.task.agents.length,3);
  assert.equal(status.body.task.latest_checkpoint.progress_log_source,'canonical');
  const invalid=await io.call('pilah_evidence',{workspace:io.work,operation:'task_handoff',
   id:started.body.task_id,conversation_id:'mcp-third-session-2026',parent_conversation_id:'unknown-session-2026'});
  assert.equal(invalid.isError,true);
  const conflict=await io.call('pilah_evidence',{workspace:io.work,operation:'task_checkpoint',
   id:started.body.task_id,v1:1,completed:['Stale write']});
  assert.equal(conflict.isError,true);
  const invalidSchema=await io.call('pilah_evidence',{workspace:io.work,operation:'task_handoff',
   id:started.body.task_id,conversation_id:'mcp-fourth-session-2026',role:'owner'});
  assert.equal(invalidSchema.isError,true);
 }finally{await io.close()}
});


test('real MCP stdio: task loop check is explicit, bounded and read-only',async()=>{
 const io=start();
 try{
  await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  const allowed=path.join(io.home,'.config','pilah');
  fs.mkdirSync(allowed,{recursive:true});
  fs.writeFileSync(path.join(allowed,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(io.work)]}));
  const started=await io.call('pilah_evidence',{workspace:io.work,operation:'task_start',
   task_summary:'Check repeated tool activity',conversation_id:'mcp-loop-owner-session-2026'});
  assert.equal(started.isError,false);
  const result=await io.call('pilah_evidence',{workspace:io.work,operation:'task_loop_check',
   id:started.body.task_id});
  assert.equal(result.isError,false);
  assert.equal(result.body.status,'analyzed');
  assert.equal(result.body.events_since_checkpoint,0);
  assert.equal(result.body.automatic_intervention,false);
 }finally{await io.close()}
});

test('real PostToolUse hook records linked task activity and MCP detects repeated reads',async()=>{
 const io=start();
 try{
  await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  const allowed=path.join(io.home,'.config','pilah');
  fs.mkdirSync(allowed,{recursive:true});
  fs.writeFileSync(path.join(allowed,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(io.work)]}));
  const conversation='mcp-hook-loop-owner-2026';
  const started=await io.call('pilah_evidence',{workspace:io.work,operation:'task_start',task_summary:'Detect repeated native file reads',conversation_id:conversation});
  assert.equal(started.isError,false);
  const hookEnv={...process.env,HOME:io.home,USERPROFILE:io.home,PILAH_DATA_DIR:path.join(io.base,'db')};
  const payload={hookEventName:'PostToolUse',conversationId:conversation,workspacePaths:[io.work],toolCall:{name:'read_file',args:{path:'src/checkin.js'}}};
  for(let i=0;i<3;i++){
   const observed=spawnSync(process.execPath,['scripts/hook.mjs'],{cwd:path.resolve('.'),input:JSON.stringify(payload),env:hookEnv,encoding:'utf8',timeout:15000});
   assert.equal(observed.status,0,observed.stderr);
   assert.deepEqual(JSON.parse(observed.stdout.trim()),{});
  }
  const result=await io.call('pilah_evidence',{workspace:io.work,operation:'task_loop_check',id:started.body.task_id});
  assert.equal(result.isError,false);
  assert.equal(result.body.events_since_checkpoint,3);
  assert.ok(result.body.findings.some(x=>x.type==='repeated_file_read'&&x.evidence_count===3));
  assert.equal(result.body.automatic_intervention,false);
  const {Store}=await import('../src/storage.mjs');
  const db=new Store(path.join(io.base,'db'));
  try{
   const rows=db.all('SELECT target_hash,tool_name FROM task_activity WHERE task_id=?',started.body.task_id);
   assert.equal(rows.length,3);
   assert.ok(rows.every(row=>row.tool_name==='read_file'));
   assert.ok(rows.every(row=>!JSON.stringify(row).includes('src/checkin.js')));
  }finally{db.close()}
 }finally{await io.close()}
});

test('real MCP stdio: task context capture and selective invalidation',async()=>{
 const io=start();
 try{
  await io.request('initialize',{protocolVersion:'2025-03-26',capabilities:{}});
  const allowed=path.join(io.home,'.config','pilah');
  fs.mkdirSync(allowed,{recursive:true});
  fs.writeFileSync(path.join(allowed,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(io.work)]}));
  fs.writeFileSync(path.join(io.work,'src','service.js'),'export const charge = (amount) => amount;');
  fs.writeFileSync(path.join(io.work,'src','checkin.js'),"import {charge} from './service.js'; export const run = () => charge(1);");
  const started=await io.call('pilah_evidence',{workspace:io.work,operation:'task_start',task_summary:'Incremental MCP task'});
  assert.equal(started.isError,false);
  const captured=await io.call('pilah_evidence',{workspace:io.work,operation:'task_context_capture',
   id:started.body.task_id,v1:1,paths:['src/checkin.js']});
  assert.equal(captured.isError,false);
  assert.equal(captured.body.captured_files,2);
  const restored=await io.call('pilah_evidence',{workspace:io.work,operation:'task_context_restore',id:started.body.task_id});
  assert.equal(restored.isError,false);
  assert.equal(restored.body.captured_files_unchanged,true);
  fs.writeFileSync(path.join(io.work,'src','service.js'),'export const charge = (amount) => amount * 2;');
  const stale=await io.call('pilah_evidence',{workspace:io.work,operation:'task_context_restore',id:started.body.task_id});
  assert.equal(stale.isError,false);
  assert.equal(stale.body.requires_reread,true);
  assert.deepEqual(stale.body.reread_paths,['src/service.js']);
 }finally{await io.close()}
});
