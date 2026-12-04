import {safeFile,sha256,readSafeBytesFile} from './security.mjs';

const TASK_ID=/^[A-Za-z0-9_-]{12,64}$/;
const MAX_FILE_BYTES=512*1024;
const MAX_TOTAL_BYTES=2*1024*1024;
const MAX_SELECTED=12;
const MAX_CONTEXT_FILES=24;

function readFingerprint(root,rel){
 const full=safeFile(root,rel);
 const read=readSafeBytesFile(full,{maxBytes:MAX_FILE_BYTES});
 if(!read.ok)throw Error('Context file could not be safely read: '+read.reason);
 const bytes=read.bytes;
 if(bytes.includes(0))throw Error('Binary files cannot be captured as task context');
 return {path:rel,content_sha:sha256(bytes),bytes:bytes.length,mtime_ms:read.stat.mtimeMs,ctime_ms:read.stat.ctimeMs};
}

export function captureTaskContext(store,workspaceId,root,{taskId,expectedVersion,sourceRevision,paths=[]}={}){
 if(typeof taskId!=='string'||!TASK_ID.test(taskId))throw Error('Invalid task_id');
 if(!Number.isInteger(expectedVersion)||expectedVersion<1)throw Error('expected_version is required');
 if(typeof sourceRevision!=='string'||!sourceRevision||sourceRevision.length>128)throw Error('A bounded source revision is required');
 if(!Array.isArray(paths)||paths.length<1||paths.length>MAX_SELECTED||paths.some(p=>typeof p!=='string'||!p.trim()||p.length>500))throw Error('paths must contain 1 to 12 relative workspace paths');
 const selected=[...new Set(paths.map(p=>p.trim()))];
 if(selected.length!==paths.length)throw Error('Duplicate task context paths are not allowed');

 const roles=new Map(selected.map(p=>[p,'selected']));
 const omittedDependencies=new Set();
 for(const rel of selected){
  const imports=store.all("SELECT target FROM edges WHERE workspace_id=? AND source=? AND kind='IMPORTS' ORDER BY target LIMIT 24",workspaceId,'file:'+rel);
  for(const edge of imports){
   if(typeof edge.target!=='string'||!edge.target.startsWith('file:'))continue;
   const dependency=edge.target.slice(5);
   if(!dependency||roles.has(dependency))continue;
   if(roles.size<MAX_CONTEXT_FILES)roles.set(dependency,'dependency');
   else omittedDependencies.add(dependency);
  }
 }
 if(roles.size>MAX_CONTEXT_FILES)throw Error('Task context dependency limit exceeded');
 const fingerprints=[];let totalBytes=0;
 for(const [rel,role] of roles){
  const fingerprint=readFingerprint(root,rel);
  const indexed=store.get('SELECT content_sha FROM files WHERE workspace_id=? AND path=?',workspaceId,rel);
  if(role==='dependency'&&!indexed)throw Error('An indexed dependency disappeared during context capture');
  if(indexed&&indexed.content_sha!==fingerprint.content_sha)throw Error('Workspace changed during context capture; retry with a fresh revision');
  totalBytes+=fingerprint.bytes;
  if(totalBytes>MAX_TOTAL_BYTES)throw Error('Task context exceeds the total capture budget');
  fingerprints.push({...fingerprint,role});
 }
 const at=new Date().toISOString();
 return store.transaction(()=>{
  const task=store.get('SELECT id,version,status,phase FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);
  if(!task)throw Error('Task not found in this workspace');
  if(task.version!==expectedVersion)throw Error('Task version conflict; reload current task before capturing context');
  const previous=store.get('SELECT * FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 1',taskId);
  if(!previous)throw Error('Task has no checkpoint to attach context to');
  const sequence=store.get('SELECT COALESCE(MAX(sequence),0)+1 AS n FROM task_checkpoints WHERE task_id=?',taskId).n;
  const version=expectedVersion+1;
  store.run('INSERT INTO task_checkpoints(task_id,sequence,source_revision,completed_json,pending_json,decisions_json,acceptance_json,next_action,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
   taskId,sequence,sourceRevision,previous.completed_json,previous.pending_json,previous.decisions_json,previous.acceptance_json,previous.next_action,at);
  store.run('UPDATE tasks SET version=?,updated_at=? WHERE id=? AND workspace_id=? AND version=?',version,at,taskId,workspaceId,expectedVersion);
  const insert=store.db.prepare('INSERT INTO task_context_files(task_id,checkpoint_sequence,file_path,content_sha,role,bytes,mtime_ms,ctime_ms) VALUES(?,?,?,?,?,?,?,?)');
  for(const file of fingerprints)insert.run(taskId,sequence,file.path,file.content_sha,file.role,file.bytes,file.mtime_ms,file.ctime_ms);
  store.run('DELETE FROM task_checkpoints WHERE task_id=? AND sequence NOT IN (SELECT sequence FROM task_checkpoints WHERE task_id=? ORDER BY sequence DESC LIMIT 20)',taskId,taskId);
  return {task_id:taskId,sequence,version,source_revision:sourceRevision,captured_files:fingerprints.length,selected_files:selected.length,dependency_files:fingerprints.length-selected.length,omitted_dependency_files:omittedDependencies.size,unindexed_selected_files:fingerprints.filter(x=>x.role==='selected'&&!store.get('SELECT content_sha FROM files WHERE workspace_id=? AND path=?',workspaceId,x.path)).length,bytes_captured:totalBytes,files:fingerprints.map(({path,role,bytes})=>({path,role,bytes})),verified:false};
 });
}

export function restoreTaskContext(store,workspaceId,root,{taskId,currentRevision=null}={}){
 if(typeof taskId!=='string'||!TASK_ID.test(taskId))throw Error('Invalid task_id');
 const task=store.get('SELECT id,version,status FROM tasks WHERE id=? AND workspace_id=?',taskId,workspaceId);
 if(!task)return {status:'not_found'};
 const checkpoint=store.get(`SELECT c.sequence,c.source_revision FROM task_checkpoints c JOIN task_context_files f ON f.task_id=c.task_id AND f.checkpoint_sequence=c.sequence WHERE c.task_id=? GROUP BY c.task_id,c.sequence ORDER BY c.sequence DESC LIMIT 1`,taskId);
 if(!checkpoint)return {status:'no_checkpoint'};
 const files=store.all('SELECT file_path,content_sha,role,bytes FROM task_context_files WHERE task_id=? AND checkpoint_sequence=? ORDER BY role,file_path',taskId,checkpoint.sequence);
 if(!files.length)return {status:'no_context_snapshot',task_id:taskId,version:task.version,checkpoint_sequence:checkpoint.sequence};
 const unchanged=[],changed=[],unavailable=[];let bytesRead=0;
 for(const file of files){
  try{
   if(bytesRead+Number(file.bytes||0)>MAX_TOTAL_BYTES){
    unavailable.push({path:file.file_path,role:file.role,reason:'restore_budget_exceeded'});
    continue;
   }
   const fingerprint=readFingerprint(root,file.file_path);
   bytesRead+=fingerprint.bytes;
   if(fingerprint.content_sha===file.content_sha)unchanged.push({path:file.file_path,role:file.role});
   else changed.push({path:file.file_path,role:file.role});
  }catch{
   unavailable.push({path:file.file_path,role:file.role,reason:'missing_or_unreadable'});
  }
 }
 const reusable=changed.length===0&&unavailable.length===0;
 return {
  status:'checked',task_id:taskId,version:task.version,checkpoint_sequence:checkpoint.sequence,
  captured_revision:checkpoint.source_revision,current_revision:currentRevision,
  workspace_revision_changed:Boolean(currentRevision&&checkpoint.source_revision!==currentRevision),
  revision_note:currentRevision&&checkpoint.source_revision!==currentRevision
   ?'Workspace revision changed; only captured file fingerprints can establish whether these specific files remain reusable.'
   :'Captured file fingerprints are scoped to this checkpoint, not a workspace-wide freshness proof.',
  checked_files:files.length,bytes_read:bytesRead,unchanged,changed,unavailable,
  captured_files_unchanged:reusable,requires_reread:!reusable,
  reread_paths:[...changed,...unavailable].map(x=>x.path),
  scope:'Only explicitly captured files and their indexed direct imports were checked; this is not a workspace-wide freshness proof.',
  verified:false
 };
}
