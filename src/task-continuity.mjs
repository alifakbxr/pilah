import {randomUUID} from 'node:crypto';

const ID=/^[A-Za-z0-9_-]{12,64}$/;
const CONV=/^[A-Za-z0-9._:-]{4,128}$/;
const secretPattern=/(?:password|passwd|api[ _-]?key|(?:access[_-]?|refresh[_-]?)?token|cookie|authorization|private[_-]?key|secret)\s*[:=]|\bBearer\s+[A-Za-z0-9._~-]{8,}|\bgh[pousr]_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{12,}|\bAKIA[0-9A-Z]{16}\b|\bnpm_[A-Za-z0-9]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
const now=()=>new Date().toISOString();
function notes(name,value,max=8,size=200){
 if(!Array.isArray(value)||value.length>max||value.some(x=>typeof x!=='string'||!x.trim()||x.length>size))throw Error(name+' must contain bounded non-empty strings');
 if(value.some(x=>secretPattern.test(x)))throw Error('Task state contains a possible credential; remove secrets before saving');
 return value.map(x=>x.trim());
}
function summary(value,name,max){
 if(typeof value!=='string'||!value.trim()||value.length>max||secretPattern.test(value))throw Error(name+' must be a bounded non-secret string');
 return value.trim();
}
const PROGRESS_LOG_KEYS=['done_so_far','still_broken','next_step','remember_next_time'];
function validateProgressLog(value){
 if(value===undefined)return null;
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('progress_log must be an object with exactly four fields');
 const keys=Object.keys(value);
 if(keys.length!==PROGRESS_LOG_KEYS.length||PROGRESS_LOG_KEYS.some(key=>!Object.hasOwn(value,key))||keys.some(key=>!PROGRESS_LOG_KEYS.includes(key)))
  throw Error('progress_log must contain exactly done_so_far, still_broken, next_step, and remember_next_time');
 const result={};
 for(const key of PROGRESS_LOG_KEYS){
  const item=value[key];
  if(typeof item!=='string'||!item.trim()||item.length>240||/[\r\n\0]/.test(item))
   throw Error('progress_log.'+key+' must be a non-empty single-line string of at most 240 characters');
  if(secretPattern.test(item))throw Error('Progress log contains a possible credential; remove secrets before saving');
  result[key]=item.trim();
 }
 return result;
}
function renderProgressLog(value){
 return value?PROGRESS_LOG_KEYS.map(key=>key+': '+value[key]).join('\\n'):null;
}
function parse(row){
 if(!row)return null;
 const progressLog=row.progress_log_json?JSON.parse(row.progress_log_json):null;
 return {...row,completed:JSON.parse(row.completed_json),pending:JSON.parse(row.pending_json),decisions:JSON.parse(row.decisions_json),acceptance_criteria:JSON.parse(row.acceptance_json),
  progress_log:progressLog,progress_log_summary:renderProgressLog(progressLog),progress_log_source:progressLog?'canonical':'legacy_fields_only',
  progress_log_json:undefined,completed_json:undefined,pending_json:undefined,decisions_json:undefined,acceptance_json:undefined};
}
export function startTask(store,workspaceId,{goal,conversationId=null,phase='planning',acceptanceCriteria=[]}={}){
 goal=summary(goal,'goal',500);
 if(conversationId!==null&&(typeof conversationId!=='string'||!CONV.test(conversationId)))throw Error('Invalid conversation_id');
 if(!['planning','research','implementation','verification','handoff'].includes(phase))throw Error('Invalid task phase');
 acceptanceCriteria=notes('acceptance_criteria',acceptanceCriteria,12,240);
 const taskId=randomUUID().replaceAll('-','');
 const at=now();
 store.transaction(()=>{
  store.run('INSERT INTO tasks(id,workspace_id,goal,status,phase,version,created_at,updated_at) VALUES(?,?,? ,\'in_progress\',?,1,?,?)',taskId,workspaceId,goal,phase,at,at);
  store.run('INSERT INTO task_checkpoints(task_id,sequence,source_revision,completed_json,pending_json,decisions_json,acceptance_json,next_action,created_at) VALUES(?,1,NULL,\'[]\',\'[]\',\'[]\',?,?,?)',taskId,JSON.stringify(acceptanceCriteria),null,at);
  if(conversationId){
   if(store.get('SELECT task_id FROM task_agents WHERE conversation_id=?',conversationId))throw Error('Conversation is already linked to another task');
   store.run('INSERT INTO task_agents(task_id,conversation_id,parent_conversation_id,role,status,linked_at) VALUES(?,?,NULL,\'owner\',\'active\',?)',taskId,conversationId,at);
  }
  store.run('DELETE FROM tasks WHERE workspace_id=? AND id NOT IN (SELECT id FROM tasks WHERE workspace_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 50)',workspaceId,workspaceId);
 });
 return {task_id:taskId,status:'in_progress',phase,version:1,workspace_id:workspaceId,created_at:at,verified:false};
}
export function checkpointTask(store,workspaceId,{taskId,expectedVersion,sourceRevision=null,phase,completed,pending,decisions,nextAction,status,progressLog}={}){
 if(typeof taskId!=='string'||!ID.test(taskId))throw Error('Invalid task_id');
 if(!Number.isInteger(expectedVersion)||expectedVersion<1)throw Error('expected_version is required');
 if(nextAction!==undefined&&nextAction!==null)nextAction=summary(nextAction,'next_action',240);
 const canonicalProgressLog=validateProgressLog(progressLog);
 if(phase!==undefined&&!['planning','research','implementation','verification','handoff'].includes(phase))throw Error('Invalid task phase');
 if(status!==undefined&&!['in_progress','blocked','completed','cancelled'].includes(status))throw Error('Invalid task status');
 const at=now();
 return store.transaction(()=>{
  const task=store.get('SELECT id,version,status,phase FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);
  if(!task)throw Error('Task not found in this workspace');
  if(task.version!==expectedVersion)throw Error('Task version conflict; reload current task before checkpointing');
  const previous=store.get('SELECT * FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',taskId);
  completed=completed===undefined?JSON.parse(previous?.completed_json||'[]'):notes('completed',completed);
  pending=pending===undefined?JSON.parse(previous?.pending_json||'[]'):notes('pending',pending);
  decisions=decisions===undefined?JSON.parse(previous?.decisions_json||'[]'):notes('decisions',decisions);
  const seq=store.get('SELECT COALESCE(MAX(sequence),0)+1 AS n FROM task_checkpoints WHERE task_id=?',taskId).n;
  const nextVersion=expectedVersion+1;
  store.run('INSERT INTO task_checkpoints(task_id,sequence,source_revision,completed_json,pending_json,decisions_json,acceptance_json,next_action,progress_log_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
   taskId,seq,sourceRevision,JSON.stringify(completed),JSON.stringify(pending),JSON.stringify(decisions),
   previous?.acceptance_json||'[]',nextAction===undefined?(previous?.next_action??null):nextAction,
   canonicalProgressLog?JSON.stringify(canonicalProgressLog):null,at);
  store.run('UPDATE tasks SET version=?,phase=?,status=?,updated_at=? WHERE id=? AND workspace_id=? AND version=?',
   nextVersion,phase||task.phase,status||task.status,at,taskId,workspaceId,expectedVersion);
  store.run('DELETE FROM task_checkpoints WHERE task_id=? AND sequence NOT IN (SELECT sequence FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 20)',taskId,taskId);
  return {task_id:taskId,sequence:seq,version:nextVersion,status:status||task.status,phase:phase||task.phase,source_revision:sourceRevision,progress_log:canonicalProgressLog,progress_log_summary:renderProgressLog(canonicalProgressLog),progress_log_source:canonicalProgressLog?'canonical':'legacy_fields_only',verified:false,updated_at:at};
 });
}
export function getTask(store,workspaceId,{taskId,conversationId=null}={}){
 let row;
 if(taskId!==undefined){if(typeof taskId!=='string'||!ID.test(taskId))throw Error('Invalid task_id');row=store.get('SELECT * FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);}
 else if(conversationId){if(typeof conversationId!=='string'||!CONV.test(conversationId))throw Error('Invalid conversation_id');row=store.get('SELECT t.* FROM tasks t JOIN task_agents a ON a.task_id=t.id WHERE t.workspace_id=? AND a.conversation_id=? ORDER BY t.updated_at DESC LIMIT 1',workspaceId,conversationId);}
 else throw Error('Explicit task_id or conversation_id required');
 if(!row)return {status:'not_found'};
 const latest=store.get('SELECT * FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',row.id);
 const agents=store.all('SELECT conversation_id,parent_conversation_id,role,status,linked_at FROM task_agents WHERE task_id=? ORDER BY linked_at DESC LIMIT 12',row.id);
 return {status:'found',task:{...row,latest_checkpoint:parse(latest),agents,verified:false}};
}
export function linkTaskAgent(store,workspaceId,{taskId,conversationId,parentConversationId=null,role='worker'}={}){
 if(typeof taskId!=='string'||!ID.test(taskId))throw Error('Invalid task_id');
 if(typeof conversationId!=='string'||!CONV.test(conversationId))throw Error('Invalid conversation_id');
 if(parentConversationId!==null&&(typeof parentConversationId!=='string'||!CONV.test(parentConversationId)))throw Error('Invalid parent_conversation_id');
 if(!['owner','worker','reviewer'].includes(role))throw Error('Invalid agent role');
 return store.transaction(()=>{
  if(!store.get('SELECT id FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId))throw Error('Task not found in this workspace');
  if(parentConversationId&&!store.get('SELECT conversation_id FROM task_agents WHERE task_id=? AND conversation_id=?',taskId,parentConversationId))throw Error('Parent conversation must already be explicitly linked to this task');
  const existing=store.get('SELECT task_id,parent_conversation_id,role FROM task_agents WHERE conversation_id=?',conversationId);
  if(existing&&existing.task_id!==taskId)throw Error('Conversation is already linked to another task');
  const at=now();
  store.run('INSERT INTO task_agents(task_id,conversation_id,parent_conversation_id,role,status,linked_at) VALUES(?,?,?,?,\'active\',?) ON CONFLICT(conversation_id) DO UPDATE SET parent_conversation_id=excluded.parent_conversation_id,role=excluded.role,status=\'active\'',taskId,conversationId,parentConversationId,role,at);
  return {task_id:taskId,conversation_id:conversationId,parent_conversation_id:parentConversationId,role,linked:true,linkage:'explicit'};
 });
}
