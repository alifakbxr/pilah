import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {sanitizeConversationId} from './tokens.mjs';

const ALLOWED_EVENTS=new Set(['SessionStart','PreInvocation','PostInvocation','PreToolUse','PostToolUse','Stop','CliCommand','EngineOperation','Verification']);
const MAX_EVENTS=200;
const MAX_AGE_MS=7*24*60*60*1000;

function safeDir(baseDir){
  fs.mkdirSync(baseDir,{recursive:true,mode:0o700});
  const stat=fs.lstatSync(baseDir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Unsafe PILAH data directory');
  fs.chmodSync(baseDir,0o700);
  return path.join(baseDir,'hook-events');
}

function resolveExitCode(payload){
  const sources=[payload,payload?.toolCallResult,payload?.toolResponse,payload?.response,payload?.result,payload?.toolResult];
  for(const s of sources){
    if(!s||typeof s!=='object'||Array.isArray(s))continue;
    for(const k of ['exitCode','exit_code','commandExitCode','processExitCode']){
      if(Number.isSafeInteger(s[k]))return s[k];
    }
  }
  return null;
}

function resolveOutcome(payload,hookEvent,toolName){
  if(payload?.error||payload?.toolResponse?.error||payload?.toolCallResult?.error||payload?.terminationReason==='ERROR')return 'failed';
  const code=resolveExitCode(payload);
  if(code!==null)return code===0?'completed':'failed';
  if(hookEvent==='PreInvocation'||hookEvent==='PreToolUse')return 'started';
  if(hookEvent==='Stop')return 'stopped';
  if(hookEvent==='PostInvocation')return 'completed';
  if(hookEvent==='PostToolUse'&&toolName&&['run_command','run_terminal_command','terminal','execute_command'].includes(toolName))return 'unknown';
  return 'observed';
}

export function recordHookObservation(payload,{baseDir,event,source='hook',durationMs=null,evidenceRef=null,errorCategory=null,verificationStatus=null}={}){
  const hookEvent=event||payload?.hookEventName||payload?.hook_event_name;
  if(!ALLOWED_EVENTS.has(hookEvent))return null;
  const dir=safeDir(baseDir);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const dirStat=fs.lstatSync(dir);
  if(!dirStat.isDirectory()||dirStat.isSymbolicLink())throw new Error('Unsafe hook event directory');
  fs.chmodSync(dir,0o700);
  const conversationId=sanitizeConversationId(payload?.conversationId);
  const tool=payload?.toolCall?.name||payload?.toolName||null;
  const toolName=typeof tool==='string'?tool.toLowerCase().replace(/[^a-z0-9_.-]/g,'').slice(0,80)||null:null;
  const outcome=resolveOutcome(payload,hookEvent,toolName);
  const row={
    id:randomUUID(),
    timestamp:new Date().toISOString(),
    event:hookEvent,
    source:typeof source==='string'?source.slice(0,40):'hook',
    conversation_hash:conversationId?createHash('sha256').update(conversationId).digest('hex'):null,
    tool_name:toolName,
    duration_ms:Number.isSafeInteger(durationMs)&&durationMs>=0?durationMs:null,
    outcome,
    error_category:typeof errorCategory==='string'?errorCategory.slice(0,60):outcome==='failed'?'tool_or_runtime_error':null,
    evidence_ref:typeof evidenceRef==='string'?evidenceRef.slice(0,80):null,
    verification_status:typeof verificationStatus==='string'?verificationStatus.slice(0,40):(outcome==='failed'?'failed':outcome==='completed'?'observed':'unverified')
  };
  const file=path.join(dir,Date.now()+'-'+row.id+'.json');
  const flags=fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0);
  const fd=fs.openSync(file,flags,0o600);
  try{fs.writeFileSync(fd,JSON.stringify(row)+'\n')}finally{fs.closeSync(fd)}
  try{
    const files=fs.readdirSync(dir).filter(name=>/^\d+-[a-f0-9-]+\.json$/i.test(name));
    const cutoff=Date.now()-MAX_AGE_MS;
    if(files.length>MAX_EVENTS||files.some(name=>Number(name.slice(0,name.indexOf('-')))<cutoff)){
      files.sort().reverse();
      for(let i=0;i<files.length;i++){
        const ts=Number(files[i].slice(0,files[i].indexOf('-')));
        if(i>=MAX_EVENTS||!Number.isFinite(ts)||ts<cutoff){
          try{fs.unlinkSync(path.join(dir,files[i]))}catch{}
        }
      }
    }
  }catch{}
  return row;
}

export function readHookObservations(baseDir,{conversationId=null,limit=40}={}){
  const dir=path.join(baseDir,'hook-events');
  try{
    const baseStat=fs.lstatSync(baseDir);
    if(!baseStat.isDirectory()||baseStat.isSymbolicLink())return [];
    const stat=fs.lstatSync(dir);
    if(!stat.isDirectory()||stat.isSymbolicLink())return [];
  }catch{return []}
  const normalized=conversationId?sanitizeConversationId(conversationId):null;
  const expected=normalized?createHash('sha256').update(normalized).digest('hex'):null;
  const safeLimit=Math.max(1,Math.min(100,Number(limit)||40));
  const rows=[];
  let names=[];
  try{names=fs.readdirSync(dir).filter(name=>/^\d+-[a-f0-9-]+\.json$/i.test(name)).sort().reverse().slice(0,MAX_EVENTS)}catch{return []}
  for(const name of names){
    try{
      const full=path.join(dir,name),st=fs.lstatSync(full);
      if(!st.isFile()||st.isSymbolicLink()||st.size>4096)continue;
      const row=JSON.parse(fs.readFileSync(full,'utf8'));
      if(!row||!ALLOWED_EVENTS.has(row.event)||typeof row.timestamp!=='string')continue;
      if(expected&&row.conversation_hash!==expected)continue;
      rows.push(row);
      if(rows.length>=safeLimit)break;
    }catch{}
  }
  return rows;
}
