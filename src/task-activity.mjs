import {createHash} from 'node:crypto';
import path from 'node:path';
import {safeFile} from './security.mjs';

const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const READ_TOOLS=new Set(['read_file','read_multiple_files','read_many_files','view_file','open_file']);
const WRITE_TOOLS=new Set(['write_file','edit_file','write_to_file','replace_file_content','multi_replace_file_content']);
const TERMINAL_TOOLS=new Set(['run_command','run_terminal_command','terminal','execute_command']);
const now=()=>new Date().toISOString();
function nativeExitStatus(payload){
 const sources=[payload,payload?.toolCallResult,payload?.toolResponse,payload?.response,payload?.result,payload?.toolResult];
 const codes=[];
 for(const source of sources){if(!source||typeof source!=='object'||Array.isArray(source))continue;for(const key of ['exitCode','exit_code','commandExitCode','processExitCode'])if(Number.isSafeInteger(source[key]))codes.push(source[key]);}
 if(payload?.error||payload?.toolResponse?.error||payload?.toolCallResult?.error)return 'failed';
 if(!codes.length||codes.some(x=>x!==codes[0]))return 'unknown';
 return codes[0]===0?'passed':'failed';
}

export function observeTaskToolEvent(store,workspaceId,root,payload){
 const conversationId=payload?.conversationId;
 const toolName=String(payload?.toolCall?.name||payload?.toolName||'').toLowerCase();
 if(typeof conversationId!=='string'||!toolName)return {recorded:false,reason:'missing_session_or_tool'};
 let kind=null,target=null;
 const args=payload?.toolCall?.args||payload?.toolArgs||payload?.toolInput||payload?.arguments||{};
 if(READ_TOOLS.has(toolName)||WRITE_TOOLS.has(toolName)){
  const candidate=args.TargetFile||args.targetFile||args.FilePath||args.filePath||args.file_path||args.AbsolutePath||args.absolute_path||args.path||args.Path||args.file;
  if(typeof candidate!=='string'||!candidate.trim()||candidate.length>1024)return {recorded:false,reason:'no_bounded_target'};
  const absolute=path.isAbsolute(candidate)?path.resolve(candidate):path.resolve(root,candidate);
  const relative=path.relative(root,absolute).split(path.sep).join('/');
  if(!relative||relative==='..'||relative.startsWith('../')||path.isAbsolute(relative))return {recorded:false,reason:'target_outside_workspace'};
  try{safeFile(root,relative)}catch{return {recorded:false,reason:'unsafe_target'}}
  kind=READ_TOOLS.has(toolName)?'file_read':'file_write';
  target=hash(process.platform==='win32'?relative.toLowerCase():relative);
 }else if(TERMINAL_TOOLS.has(toolName)){
  const command=args.CommandLine||args.commandLine||args.command;
  if(typeof command!=='string'||!command.trim()||command.length>2000)return {recorded:false,reason:'no_bounded_command'};
  kind='terminal_command';target=hash(command.trim().replace(/\s+/g,' '));
 }else return {recorded:false,reason:'unsupported_tool'};
 const eventName=payload?.hookEventName||payload?.hook_event_name||'';
 const processStatus=TERMINAL_TOOLS.has(toolName)?nativeExitStatus(payload):null;
 const failed=Boolean(payload?.error||payload?.toolResponse?.error||payload?.toolCallResult?.error||processStatus==='failed');
 let outcome='unknown';
 if(failed)outcome='failed';
 else if(eventName==='PreToolUse')outcome='started';
 else if(TERMINAL_TOOLS.has(toolName))outcome=processStatus==='passed'?'completed':'unknown';
 else if(eventName==='PostToolUse'||payload?.toolCallResult||payload?.toolResponse||payload?.result)outcome='completed';
 const errorValue=payload?.error||payload?.toolResponse?.error||payload?.toolCallResult?.error||(processStatus==='failed'?'native_process_exit_nonzero':'');
 const errorHash=failed?hash(typeof errorValue==='string'?errorValue:JSON.stringify(errorValue).slice(0,1000)):null;
 const result=store.recordTaskActivity({workspaceId,conversationId,kind,toolName:toolName.slice(0,80),targetHash:target,outcome,errorHash});
 return {recorded:Boolean(result),task_id:result?.task_id||null};
}

export function analyzeTaskActivity(store,workspaceId,{taskId,windowMinutes=30}={}){
 if(typeof taskId!=='string'||!/^[A-Za-z0-9_-]{12,64}$/.test(taskId))throw Error('Valid task_id is required');
 if(!Number.isInteger(windowMinutes)||windowMinutes<1||windowMinutes>120)throw Error('window_minutes must be 1–120');
 const task=store.get('SELECT id,version,status,updated_at FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);
 if(!task)return {status:'not_found'};
 const latest=store.get('SELECT sequence,created_at FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',taskId);
 const since=new Date(Date.now()-windowMinutes*60_000).toISOString();
 const rows=store.all(`SELECT kind,target_hash,outcome,error_hash,created_at FROM task_activity
  WHERE task_id=? AND checkpoint_sequence=? AND created_at>=? ORDER BY created_at DESC LIMIT 200`,taskId,latest?.sequence||0,since);
 const groups=new Map();
 for(const row of rows){
  const key=row.kind+':'+(row.target_hash||'');
  const current=groups.get(key)||{kind:row.kind,count:0,failed:0,latest_at:row.created_at};
  current.count++;if(row.outcome==='failed')current.failed++;
  groups.set(key,current);
 }
 const findings=[];
 for(const item of groups.values()){
  if(item.kind==='file_read'&&item.count>=3)findings.push({type:'repeated_file_read',severity:'warning',evidence_count:item.count,detail:'Same file was read repeatedly after the latest checkpoint.',suggestion:'Reuse the current file findings; reread only if its content or source revision changed.'});
  if(item.kind==='terminal_command'&&item.count>=3&&item.failed>=2)findings.push({type:'repeated_failing_command',severity:'warning',evidence_count:item.count,detail:'The same terminal command was repeated and failed multiple times.',suggestion:'Inspect the latest error and change the hypothesis or command before retrying.'});
  if(item.kind==='file_write'&&item.count>=4)findings.push({type:'repeated_file_edits',severity:'info',evidence_count:item.count,detail:'The same file was edited repeatedly without a new task checkpoint.',suggestion:'Checkpoint the verified change and remaining work before another edit cycle.'});
 }
 const errors=rows.filter(x=>x.error_hash);
 const errorGroups=new Map();
 for(const row of errors){const n=errorGroups.get(row.error_hash)||{count:0,latest_at:row.created_at};n.count++;errorGroups.set(row.error_hash,n)}
 for(const item of errorGroups.values())if(item.count>=3)findings.push({type:'repeated_error',severity:'warning',evidence_count:item.count,detail:'The same error fingerprint recurred after the latest checkpoint.',suggestion:'Stop blind retries; refresh tool state and revise the recovery approach.'});
 const activityCount=rows.length;
 if(activityCount>=12&&findings.length===0)findings.push({type:'high_activity_without_checkpoint',severity:'info',evidence_count:activityCount,detail:'Many supported tool events occurred without a new checkpoint.',suggestion:'Save a concise progress checkpoint if meaningful work has been completed.'});
 return {status:'analyzed',task_id:taskId,task_version:task.version,task_status:task.status,
  window_minutes:windowMinutes,events_since_checkpoint:activityCount,checkpoint_sequence:latest?.sequence||0,
  findings,signal_scope:'Only supported PostToolUse events for explicitly task-linked conversations; not a complete agent trace.',
  automatic_intervention:false,verified:false,analyzed_at:now()};
}
