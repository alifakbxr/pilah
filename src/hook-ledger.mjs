import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {sanitizeConversationId} from './tokens.mjs';

const ALLOWED_EVENTS=new Set(['SessionStart','PreInvocation','PostInvocation','PreToolUse','PostToolUse','Stop']);
const MAX_EVENTS=200;
const MAX_AGE_MS=7*24*60*60*1000;

function safeDir(baseDir){
  fs.mkdirSync(baseDir,{recursive:true,mode:0o700});
  const stat=fs.lstatSync(baseDir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Unsafe PILAH data directory');
  fs.chmodSync(baseDir,0o700);
  return path.join(baseDir,'hook-events');
}

export function recordHookObservation(payload,{baseDir,event}={}){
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
  const row={
    id:randomUUID(),
    timestamp:new Date().toISOString(),
    event:hookEvent,
    conversation_hash:conversationId?createHash('sha256').update(conversationId).digest('hex'):null,
    tool_name:toolName,
    outcome:payload?.error?'error':hookEvent==='PreInvocation'?'started':hookEvent==='PostInvocation'?'completed':hookEvent==='Stop'?'stopped':'observed'
  };
  const file=path.join(dir,Date.now()+'-'+row.id+'.json');
  const flags=fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0);
  const fd=fs.openSync(file,flags,0o600);
  try{fs.writeFileSync(fd,JSON.stringify(row)+'\n')}finally{fs.closeSync(fd)}
  try{
    const files=fs.readdirSync(dir).filter(name=>/^\d+-[a-f0-9-]+\.json$/i.test(name)).sort().reverse();
    const cutoff=Date.now()-MAX_AGE_MS;
    for(let i=0;i<files.length;i++){
      const full=path.join(dir,files[i]);
      try{
        const stat=fs.lstatSync(full);
        if(!stat.isFile()||stat.isSymbolicLink()||i>=MAX_EVENTS||stat.mtimeMs<cutoff)fs.unlinkSync(full);
      }catch{}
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
      if(!st.isFile()||st.isSymbolicLink()||st.size>2048)continue;
      const row=JSON.parse(fs.readFileSync(full,'utf8'));
      if(!row||!ALLOWED_EVENTS.has(row.event)||typeof row.timestamp!=='string')continue;
      if(expected&&row.conversation_hash!==expected)continue;
      rows.push(row);
      if(rows.length>=safeLimit)break;
    }catch{}
  }
  return rows;
}
