import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {safeFile,sha256} from './security.mjs';
import {localEvidencePolicy} from './acceptance-matrix.mjs';

const TASK_ID=/^[A-Za-z0-9_-]{12,64}$/;
const PLAN_ID=/^apl-[A-Za-z0-9-]{8,100}$/;
const REVISION=/^[a-f0-9]{32,64}$/;
const REVIEW_SHA=/^sha256:[a-f0-9]{64}$/;
const SECRET=/(?:password|passwd|api[ _-]?key|(?:access[_-]?|refresh[_-]?)?token|cookie|authorization|private[_-]?key|secret)\s*[:=]|\bBearer\s+[A-Za-z0-9._~-]{8,}|\bgh[pousr]_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{12,}|\bAKIA[0-9A-Z]{16}\b|\bnpm_[A-Za-z0-9]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const CRITERION_KEYS=['id','status','evidence_refs','note'];
const FINDING_KEYS=['criterion_id','severity','path','line','symbol','failure_mechanism','impact','evidence_refs'];
const own=(value,key)=>Object.hasOwn(value,key);

function object(value,name,allowed,required=[]){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error(name+' must be an object');
 for(const key of Object.keys(value))if(!allowed.includes(key))throw Error('Unknown '+name+' property: '+key);
 for(const key of required)if(!own(value,key))throw Error(name+'.'+key+' is required');
 return value;
}
function text(value,name,max){
 if(typeof value!=='string'||!value.trim()||value.length>max||/[\r\n\0]/.test(value)||SECRET.test(value))
  throw Error(name+' must be a bounded non-empty single-line string without credentials');
 return value.trim();
}
function boundedStrings(value,name,maxItems,maxLength){
 if(!Array.isArray(value)||value.length>maxItems)throw Error(name+' must be an array of at most '+maxItems+' items');
 return value.map((item,index)=>text(item,name+'['+index+']',maxLength));
}
function exactSet(actual,expected,name){
 if(actual.length!==expected.length||new Set(actual).size!==actual.length||actual.some(id=>!expected.includes(id)))
  throw Error(name+' must exactly match the frozen acceptance plan IDs');
}
function readJson(value,name){
 try{return JSON.parse(value)}catch{throw Error(name+' contains invalid stored JSON')}
}
function safeWorkspaceFile(store,root,workspaceId,rel){
 const normalized=text(rel,'file path',500);
 if(normalized.startsWith('/')||normalized.includes('\\')||normalized.split('/').some(part=>!part||part==='.'||part==='..'))
  throw Error('Unsafe relative file path: '+normalized);
 const indexed=store.get('SELECT content_sha,bytes FROM files WHERE workspace_id=? AND path=?',workspaceId,normalized);
 if(!indexed)throw Error('File is not present in the current workspace index: '+normalized);
 const full=safeFile(root,normalized);
 const stat=fs.statSync(full);
 if(!stat.isFile()||stat.size>4*1024*1024)throw Error('Audit source file is not a bounded regular file: '+normalized);
 const bytes=fs.readFileSync(full);
 if(bytes.length!==indexed.bytes||sha256(bytes)!==indexed.content_sha)
  throw Error('Source file changed after the current indexed snapshot: '+normalized);
 return {path:normalized,full,stat};
}
function planCriteria(saved){
 if(sha256(saved.criteria_json)!==saved.manifest_sha)throw Error('Acceptance plan integrity mismatch');
 const criteria=readJson(saved.criteria_json,'Acceptance plan');
 if(!Array.isArray(criteria)||criteria.length<1||criteria.length>40)throw Error('Persisted acceptance plan is empty or exceeds 40 criteria');
 const ids=[];
 for(const c of criteria){
  if(!c||typeof c!=='object'||Array.isArray(c)||typeof c.id!=='string'||!c.id.trim())throw Error('Persisted acceptance plan has an invalid criterion');
  ids.push(c.id);
 }
 if(new Set(ids).size!==ids.length)throw Error('Persisted acceptance plan contains duplicate criterion IDs');
 return criteria;
}
export function validateTaskPlanScope(store,workspaceId,taskId,criteria){
 if(typeof taskId!=='string'||!TASK_ID.test(taskId))throw Error('A valid task_id is required to bind an acceptance plan');
 const task=store.get('SELECT id FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);
 if(!task)throw Error('Task not found in this authorized workspace');
 const checkpoint=store.get('SELECT * FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',taskId);
 if(!checkpoint)throw Error('Task has no persisted checkpoint');
 verifyTaskPlanBinding(checkpoint,criteria);
 return {task_id:taskId,checkpoint_sequence:checkpoint.sequence};
}
function verifyTaskPlanBinding(checkpoint,criteria){
 const frozen=readJson(checkpoint.acceptance_json||'[]','Task checkpoint acceptance criteria');
 if(!Array.isArray(frozen)||frozen.length!==criteria.length||!frozen.length)
  throw Error('The persisted plan must exactly match acceptance criteria frozen when the task was created');
 const descriptions=criteria.map(c=>typeof c.description==='string'?c.description.trim():c.id);
 if(frozen.some((item,index)=>typeof item!=='string'||item.trim()!==descriptions[index]))
  throw Error('The persisted plan does not match this task checkpoint acceptance criteria');
}
function normalizeCriteria(input,plan){
 if(!Array.isArray(input)||input.length>40)throw Error('audit.criteria must contain the exact frozen criteria set');
 const normalized=input.map((item,index)=>{
  object(item,'audit.criteria['+index+']',CRITERION_KEYS,['id','status']);
  const id=text(item.id,'criterion id',160);
  const status=item.status;
  if(!['pass','fail','inconclusive'].includes(status))throw Error('Invalid audit criterion status: '+id);
  const evidenceRefs=boundedStrings(item.evidence_refs??[],'evidence_refs',8,100);
  if(new Set(evidenceRefs).size!==evidenceRefs.length)throw Error('Duplicate evidence reference for criterion '+id);
  const note=item.note===undefined?null:text(item.note,'criterion note',240);
  return {id,status,evidence_refs:evidenceRefs,...(note?{note}:{})};
 });
 exactSet(normalized.map(c=>c.id),plan.map(c=>c.id),'audit.criteria IDs');
 return normalized;
}
function normalizeFindings(input,plan,store,root,workspaceId){
 if(!Array.isArray(input)||input.length>3)throw Error('audit.findings must contain at most three highest-impact findings');
 const ids=new Set(plan.map(c=>c.id));
 const findings=input.map((item,index)=>{
  object(item,'audit.findings['+index+']',FINDING_KEYS,['criterion_id','severity','path','line','failure_mechanism','impact']);
  const criterionId=text(item.criterion_id,'finding criterion_id',160);
  if(!ids.has(criterionId))throw Error('Finding references an unknown criterion: '+criterionId);
  if(!['critical','high','medium','low'].includes(item.severity))throw Error('Invalid finding severity');
  if(!Number.isInteger(item.line)||item.line<1)throw Error('Finding line must be a positive integer');
  const file=safeWorkspaceFile(store,root,workspaceId,item.path);
  const source=fs.readFileSync(file.full,'utf8');
  const lines=source.split(/\r?\n/);
  const lineCount=lines.length-(lines.length>1&&lines.at(-1)===''?1:0);
  if(item.line>Math.max(1,lineCount))throw Error('Finding line is outside the current file: '+file.path);
  const mechanism=text(item.failure_mechanism,'finding failure_mechanism',240);
  const impact=text(item.impact,'finding impact',240);
  const symbol=item.symbol===undefined?null:text(item.symbol,'finding symbol',160);
  const evidenceRefs=boundedStrings(item.evidence_refs??[],'finding evidence_refs',8,100);
  for(const ref of evidenceRefs){
   const evidence=store.get('SELECT criterion_id FROM evidence WHERE workspace_id=? AND id=?',workspaceId,ref);
   if(!evidence||evidence.criterion_id!==criterionId)throw Error('Finding evidence reference does not match criterion '+criterionId);
  }
  return {criterion_id:criterionId,severity:item.severity,path:file.path,line:item.line,
   ...(symbol?{symbol}:{}),failure_mechanism:mechanism,impact,evidence_refs:evidenceRefs};
 });
 return findings;
}
function normalizeScope(input,store,root,workspaceId){
 object(input??{},'audit.surgical_scope',['files','symbols'],[]);
 const files=boundedStrings(input?.files??[],'surgical_scope.files',20,500);
 const symbols=boundedStrings(input?.symbols??[],'surgical_scope.symbols',20,160);
 const normalizedFiles=[];
 for(const rel of files)normalizedFiles.push(safeWorkspaceFile(store,root,workspaceId,rel).path);
 return {files:[...new Set(normalizedFiles)],symbols:[...new Set(symbols)]};
}
function findRunForEvidence(store,workspaceId,evidenceId,criterionId,revision,planIds){
 const marker='%'+JSON.stringify(evidenceId)+'%';
 const rows=store.all('SELECT id,revision_id,criteria_json FROM runs WHERE workspace_id=? AND criteria_json LIKE ? ORDER BY created_at DESC LIMIT 50',workspaceId,marker);
 for(const row of rows){
  if(row.revision_id!==revision)continue;
  let criteria;try{criteria=JSON.parse(row.criteria_json)}catch{continue}
  if(!Array.isArray(criteria))continue;
  const ids=criteria.map(c=>c?.id).filter(x=>typeof x==='string');
  if(ids.length!==planIds.length||new Set(ids).size!==ids.length||planIds.some(id=>!ids.includes(id)))continue;
  if(criteria.some(c=>c?.id===criterionId&&c?.evidence_id===evidenceId))return {run:row,criterion:criteria.find(c=>c?.id===criterionId&&c?.evidence_id===evidenceId)};
 }
 return null;
}
function loadEvidenceReference(store,workspaceId,evidenceId,criterionId){
 if(!/^ev-[A-Za-z0-9_-]{8,100}$/.test(evidenceId))throw Error('Invalid evidence reference: '+evidenceId);
 const row=store.get('SELECT * FROM evidence WHERE workspace_id=? AND id=?',workspaceId,evidenceId);
 if(!row)throw Error('Evidence reference is missing or belongs to another workspace: '+evidenceId);
 if(row.criterion_id!==criterionId)throw Error('Evidence reference does not match criterion '+criterionId);
 const metadata=readJson(row.metadata_json,'Evidence metadata');
 return {row,metadata};
}
function validateEvidenceForPass(store,workspaceId,root,revision,criterion,evidenceId,planId,planIds){
 const {row,metadata}=loadEvidenceReference(store,workspaceId,evidenceId,criterion.id);
 const match=findRunForEvidence(store,workspaceId,evidenceId,criterion.id,revision,planIds);
 let artifactIntact=false;
 try{
  const full=safeFile(root,row.artifact_path),stat=fs.statSync(full);
  if(stat.isFile()&&stat.size<=4*1024*1024)artifactIntact=sha256(fs.readFileSync(full))===row.artifact_sha;
 }catch{}
 const expectedType=criterion.evidence_type||'unspecified';
 const typeMatches=metadata.requested_evidence_type===expectedType;
 const sameRevision=row.revision_id===revision&&match?.run.revision_id===revision;
 const planMatches=metadata.plan_id===planId;
 const passed=row.status==='passed'&&match?.criterion?.status==='passed'&&artifactIntact&&sameRevision&&typeMatches&&planMatches;
 return {row,metadata,run:match?.run||null,artifact_intact:artifactIntact,same_revision:sameRevision,type_matches:typeMatches,plan_matches:planMatches,result_status:match?.criterion?.status||null,passed};
}
function aggregate(verdicts,{stale=false,reviewerLinked=false}={}){
 if(stale)return 'stale';
 if(verdicts.some(c=>c.status==='fail'))return 'fail';
 if(!reviewerLinked||verdicts.some(c=>c.status!=='pass'))return 'inconclusive';
 return 'pass';
}

export function auditTaskReview(store,workspaceId,root,currentRevision,{
 taskId,planId,audit,reviewContextSha,reviewPacketRevision,activeConversationId
}={}){
 if(typeof taskId!=='string'||!TASK_ID.test(taskId))throw Error('A valid task id is required for audit');
 if(typeof planId!=='string'||!PLAN_ID.test(planId))throw Error('A persisted acceptance plan_id is required for audit');
 object(audit,'audit',['task_version','checkpoint_sequence','source_revision','review_context_sha','criteria','findings','manual_checks','surgical_scope'],
  ['task_version','checkpoint_sequence','source_revision','review_context_sha','criteria']);
 if(!Number.isInteger(audit.task_version)||audit.task_version<1)throw Error('audit.task_version must be a positive integer');
 if(!Number.isInteger(audit.checkpoint_sequence)||audit.checkpoint_sequence<1)throw Error('audit.checkpoint_sequence must be a positive integer');
 if(typeof audit.source_revision!=='string'||!REVISION.test(audit.source_revision))throw Error('Invalid audit.source_revision');
 if(typeof audit.review_context_sha!=='string'||!REVIEW_SHA.test(audit.review_context_sha))throw Error('Invalid audit.review_context_sha');
 if(typeof reviewContextSha!=='string'||!REVIEW_SHA.test(reviewContextSha))throw Error('Current review context fingerprint is unavailable');

 const task=store.get('SELECT id,workspace_id,version,status,phase FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);
 if(!task)throw Error('Task not found in this authorized workspace');
 const checkpoint=store.get('SELECT * FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',taskId);
 if(!checkpoint)throw Error('Task has no persisted checkpoint');
 const saved=store.get('SELECT * FROM acceptance_plans WHERE workspace_id=? AND id=?',workspaceId,planId);
 if(!saved)throw Error('Unknown or unauthorized persisted acceptance plan');
 const binding=store.get('SELECT task_id,workspace_id FROM task_acceptance_plans WHERE plan_id=? AND workspace_id=?',planId,workspaceId);
 if(!binding||binding.task_id!==taskId)throw Error('Acceptance plan is not explicitly bound to this task');
 const plan=planCriteria(saved);
 verifyTaskPlanBinding(checkpoint,plan);
 const criteria=normalizeCriteria(audit.criteria,plan);
 const findings=normalizeFindings(audit.findings??[],plan,store,root,workspaceId);
 const findingIds=new Set(findings.map(f=>f.criterion_id));
 for(const item of criteria)if(item.status==='fail'&&!findingIds.has(item.id))
  throw Error('FAIL criterion requires at least one concrete finding: '+item.id);
 const manualClaims=boundedStrings(audit.manual_checks??[],'audit.manual_checks',8,240);
 const surgicalScope=normalizeScope(audit.surgical_scope??{},store,root,workspaceId);

 const activeId=typeof activeConversationId==='string'?activeConversationId:null;
 const agent=activeId?store.get('SELECT conversation_id,parent_conversation_id,role,status FROM task_agents WHERE task_id=? AND conversation_id=?',taskId,activeId):null;
 const parent=agent?.parent_conversation_id?store.get('SELECT conversation_id,role,status FROM task_agents WHERE task_id=? AND conversation_id=?',taskId,agent.parent_conversation_id):null;
 const reviewerLinked=agent?.role==='reviewer'&&agent.status==='active'&&parent?.role==='owner'&&parent.status==='active';
 const reviewerConversationId=reviewerLinked?agent.conversation_id:null;

 const staleReasons=[];
 if(audit.task_version!==task.version)staleReasons.push('Task version changed after the review packet was prepared');
 if(audit.checkpoint_sequence!==checkpoint.sequence)staleReasons.push('Task checkpoint changed after the review packet was prepared');
 if(audit.source_revision!==currentRevision||checkpoint.source_revision!==currentRevision||saved.revision_id!==currentRevision||reviewPacketRevision!==currentRevision)
  staleReasons.push('Acceptance plan, task checkpoint, or submitted revision differs from the current indexed revision');
 if(audit.review_context_sha!==reviewContextSha)staleReasons.push('Review context fingerprint changed after the Checker prepared the report');
 if(staleReasons.length){
  for(const item of criteria){item.status='stale';item.reason=staleReasons[0]}
 }

 const runLinks=new Map();
 const planIds=plan.map(c=>c.id);
 for(const item of criteria){
  const definition=plan.find(c=>c.id===item.id);
  const refs=item.evidence_refs.map(ref=>loadEvidenceReference(store,workspaceId,ref,item.id));
  if(item.status==='pass'&&!staleReasons.length){
   if(!item.evidence_refs.length){
    item.status='inconclusive';item.reason='No machine evidence references were supplied';
   }else if(!localEvidencePolicy(definition).locally_attestable){
    item.status='inconclusive';item.reason=localEvidencePolicy(definition).reason;
   }else{
    const validated=item.evidence_refs.map(ref=>validateEvidenceForPass(store,workspaceId,root,currentRevision,definition,ref,planId,planIds));
    if(!validated.length||validated.some(x=>!x.passed)){
     item.status='inconclusive';item.reason='Every referenced item must be matching, intact, current-revision machine evidence assessed against this persisted plan';
    }else{
     for(const evidence of validated)runLinks.set(evidence.run.id,evidence.run);
    }
   }
  }else if(!staleReasons.length){
   for(const ref of item.evidence_refs){
    const evidence=validateEvidenceForPass(store,workspaceId,root,currentRevision,definition,ref,planId,planIds);
    if(evidence.run&&evidence.artifact_intact&&evidence.same_revision&&evidence.plan_matches)
     runLinks.set(evidence.run.id,evidence.run);
   }
  }
 }

 const verdict=aggregate(criteria,{stale:staleReasons.length>0,reviewerLinked});
 const recordedAt=new Date().toISOString();
 const reviewId='review-'+randomUUID().replaceAll('-','');
 const manualRecords=manualClaims.map(claim=>({claim,source:'checker_submission',reviewer_conversation_id:reviewerConversationId,recorded_at:recordedAt}));
 store.transaction(()=>{
  for(const run of runLinks.values()){
   store.run('INSERT OR IGNORE INTO task_verification_links(workspace_id,task_id,checkpoint_sequence,plan_id,run_id,source_revision,created_at) VALUES(?,?,?,?,?,?,?)',
    workspaceId,taskId,checkpoint.sequence,planId,run.id,currentRevision,recordedAt);
  }
  store.run('INSERT INTO task_reviews(id,workspace_id,task_id,task_version,checkpoint_sequence,plan_id,source_revision,review_context_sha,reviewer_conversation_id,verdict,criteria_json,findings_json,manual_checks_json,surgical_scope_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
   reviewId,workspaceId,taskId,task.version,checkpoint.sequence,planId,currentRevision,reviewContextSha,reviewerConversationId,verdict,
   JSON.stringify(criteria),JSON.stringify(findings),JSON.stringify(manualRecords),JSON.stringify(surgicalScope),recordedAt);
 });
 return {
  task_id:taskId,review_id:reviewId,task_version:task.version,checkpoint_sequence:checkpoint.sequence,
  plan_id:planId,source_revision:currentRevision,review_context_sha:reviewContextSha,
  submitted_source_revision:audit.source_revision,submitted_review_context_sha:audit.review_context_sha,
  reviewer:{conversation_linked:!!reviewerConversationId,role:reviewerConversationId?'reviewer':null,identity_attested:false},
  verdict,criteria,findings,manual_checks:manualRecords,surgical_scope:surgicalScope,
  assurance:'reviewer_report_only',ready_for_human_acceptance:false,
  stale_reasons:staleReasons,
  ...(reviewerLinked?{}:{limitations:['No active reviewer conversation linked under this task; this report cannot be treated as an independent Checker review.']}),
  limits:['Review output is a bounded report over the latest indexed snapshot, not proof of a complete live filesystem rescan.','Reviewer conversation linkage is trace metadata, not authenticated identity or cryptographic independence.','Manual checks are reviewer claims and cannot satisfy machine evidence requirements.']
 };
}

function stableArgsSignature(args){
 if(!args||typeof args!=='object')return String(args??'');
 const keys=Object.keys(args).sort();
 return keys.map(k=>`${k}=${JSON.stringify(args[k])}`).join('&');
}

/**
 * Argument-aware loop detector (adapted from gemini-cli loopDetectionService).
 * Distinguishes productive cross-file batch work (different paths/line ranges/queries)
 * from unproductive identical or alternating retry cycles.
 */
export function detectToolCallLoop(events,{threshold=5,alternatingThreshold=4}={}){
 if(!Array.isArray(events)||events.length===0){
  return {loop_detected:false,loop_type:null,count:0,signature:null,recommendation:'healthy'};
 }
 const normalized=events.slice(-100).map(ev=>{
  const tool=String(ev?.tool||ev?.name||'unknown');
  const args=ev?.args&&typeof ev.args==='object'?ev.args:{};
  const sig=`${tool}::${stableArgsSignature(args)}::${ev?.status??ev?.exitCode??''}`;
  return {tool,sig};
 });

 // 1. Identical consecutive tool+args+outcome loop
 let maxRun=1,curRun=1,runSig=normalized[0].sig;
 for(let i=1;i<normalized.length;i++){
  if(normalized[i].sig===normalized[i-1].sig){
   curRun++;
   if(curRun>maxRun){maxRun=curRun;runSig=normalized[i].sig;}
  }else{
   curRun=1;
  }
 }
 if(maxRun>=threshold){
  return {
   loop_detected:true,
   loop_type:'identical_tool_loop',
   count:maxRun,
   signature:runSig,
   recommendation:'Stop repeating identical tool arguments; inspect failure diagnostics or switch approach.'
  };
 }

 // 2. Alternating 2-step cycle (A -> B -> A -> B) with identical arguments & outcomes
 if(normalized.length>=alternatingThreshold*2){
  const tail=normalized.slice(-(alternatingThreshold*2));
  const a=tail[0].sig,b=tail[1].sig;
  if(a!==b&&tail.every((item,idx)=>item.sig===(idx%2===0?a:b))){
   return {
    loop_detected:true,
    loop_type:'alternating_cycle_loop',
    count:alternatingThreshold,
    signature:`${a} <-> ${b}`,
    recommendation:'Break alternating edit/command cycle; summarize root cause before next edit.'
   };
  }
 }

 return {loop_detected:false,loop_type:null,count:maxRun,signature:null,recommendation:'healthy'};
}
