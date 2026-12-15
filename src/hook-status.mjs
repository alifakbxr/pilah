import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {sha256} from './security.mjs';

const RUNTIME_FILE='pilah-runtime-status.json';
const SESSIONS_DIR='runtime-sessions';
const MAX_BYTES=8*1024;
const MAX_SESSIONS=50;
const SESSION_RETENTION_MS=24*60*60*1000;
const STALE_ACTIVE_MS=300_000;

export const RUNTIME_STATES=new Set([
  'Enabled','Idle','Analyzing','Preparing Context','Executing','Verifying',
  'Waiting','Completed','Error','Degraded','Disabled','Unknown'
]);

const ACTIVE_STATES=new Set(['Analyzing','Preparing Context','Executing','Verifying']);

function atomicWriteJson(target,value){
  const dir=path.dirname(target);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const dirStat=fs.lstatSync(dir);
  if(dirStat.isSymbolicLink()||!dirStat.isDirectory())throw Error('Unsafe status directory');
  const temp=target+'.'+process.pid+'.'+randomUUID()+'.tmp';
  const bytes=Buffer.from(JSON.stringify(value)+'\n');
  if(bytes.length>MAX_BYTES)throw Error('Runtime status record exceeds limit');
  let fd=null;
  try{
    try{
      const st=fs.lstatSync(target);
      if(st.isSymbolicLink()||!st.isFile()||st.size>MAX_BYTES)throw Error('Unsafe status file');
    }catch(e){if(e.code!=='ENOENT')throw e}
    fd=fs.openSync(temp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0),0o600);
    fs.writeFileSync(fd,bytes);
    fs.closeSync(fd);
    fd=null;
    fs.renameSync(temp,target);
  }finally{
    if(fd!==null)fs.closeSync(fd);
    try{fs.unlinkSync(temp)}catch{}
  }
}

function pruneOldSessions(sessionsDir,keepFile){
  try{
    const names=fs.readdirSync(sessionsDir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n));
    if(names.length<MAX_SESSIONS)return;
    const entries=[];
    const now=Date.now();
    for(const name of names){
      const full=path.join(sessionsDir,name);
      if(full===keepFile)continue;
      try{
        const st=fs.lstatSync(full);
        if(st.isSymbolicLink()||!st.isFile()){try{fs.unlinkSync(full)}catch{}continue}
        const mtimeAge=now-st.mtimeMs;
        if(mtimeAge>SESSION_RETENTION_MS){
          try{fs.unlinkSync(full)}catch{}
          continue;
        }
        let isActive=false;
        if(mtimeAge<=STALE_ACTIVE_MS){
          const raw=JSON.parse(fs.readFileSync(full,'utf8'));
          const age=now-Date.parse(raw?.updated_at||0);
          isActive=ACTIVE_STATES.has(raw?.state)&&age<=STALE_ACTIVE_MS;
          if(!isActive&&age>SESSION_RETENTION_MS){
            try{fs.unlinkSync(full)}catch{}
            continue;
          }
        }
        entries.push({full,mtimeMs:st.mtimeMs,isActive});
      }catch{
        try{fs.unlinkSync(full)}catch{}
      }
    }
    if(entries.length>=MAX_SESSIONS){
      entries.sort((a,b)=>Number(a.isActive)-Number(b.isActive)||a.mtimeMs-b.mtimeMs);
      for(let i=0;i<=entries.length-MAX_SESSIONS;i++){
        if(!entries[i].isActive)try{fs.unlinkSync(entries[i].full)}catch{}
      }
    }
  }catch{}
}

function parseRuntimeRecord(target){
  const stat=fs.lstatSync(target);
  if(stat.isSymbolicLink()||!stat.isFile()||stat.size>MAX_BYTES)return null;
  const value=JSON.parse(fs.readFileSync(target,'utf8'));
  if(value?.schema!=='pilah-runtime-status-v2'||!RUNTIME_STATES.has(value.state)||typeof value.updated_at!=='string')return null;
  const ageMs=Date.now()-new Date(value.updated_at).getTime();
  let state=value.state;
  let isStale=false;
  if(ageMs>STALE_ACTIVE_MS&&ACTIVE_STATES.has(state)){
    state='Degraded';
    isStale=true;
  }
  return {
    state,
    activity:isStale?'Stale active state demoted after 5m inactivity':(value.activity||''),
    duration_ms:value.duration_ms??null,
    complexity:typeof value.complexity==='string'?value.complexity:null,
    conversation_hash:value.conversation_hash||null,
    workspace_name:value.workspace_name||null,
    source:value.source||null,
    error:value.error||null,
    last_hint_hash:typeof value.last_hint_hash==='string'?value.last_hint_hash:null,
    last_input_hash:typeof value.last_input_hash==='string'?value.last_input_hash:null,
    updated_at:value.updated_at,
    is_stale:isStale
  };
}

export function writeRuntimeStatus(baseDir,{state='Unknown',activity='',durationMs=null,complexity=null,lastHintHash=null,lastInputHash=null,conversationId=null,workspaceRoot=null,source=null,error=null}={}){
  if(!RUNTIME_STATES.has(state))state='Unknown';
  const root=path.resolve(baseDir);
  fs.mkdirSync(root,{recursive:true,mode:0o700});
  const rootStat=fs.lstatSync(root);
  if(rootStat.isSymbolicLink()||!rootStat.isDirectory())throw Error('Unsafe status directory');
  const convHash=typeof conversationId==='string'&&conversationId.trim()?sha256(conversationId):null;
  const validComplexities=new Set(['TRIVIAL','SIMPLE','MEDIUM','COMPLEX','CRITICAL','UNKNOWN']);
  const value={
    schema:'pilah-runtime-status-v2',
    state,
    activity:typeof activity==='string'?activity.slice(0,180):'',
    duration_ms:Number.isSafeInteger(durationMs)&&durationMs>=0?durationMs:null,
    complexity:typeof complexity==='string'&&validComplexities.has(complexity)?complexity:null,
    conversation_hash:convHash,
    workspace_name:typeof workspaceRoot==='string'?path.basename(workspaceRoot).slice(0,80):null,
    source:typeof source==='string'?source.slice(0,40):null,
    error:typeof error==='string'?error.slice(0,240):null,
    last_hint_hash:typeof lastHintHash==='string'&&/^[a-f0-9]{8,64}$/.test(lastHintHash)?lastHintHash:null,
    last_input_hash:typeof lastInputHash==='string'&&/^[a-f0-9]{8,64}$/.test(lastInputHash)?lastInputHash:null,
    updated_at:new Date().toISOString()
  };
  if(convHash){
    const sessionsDir=path.join(root,SESSIONS_DIR);
    const sessionFile=path.join(sessionsDir,convHash+'.json');
    const existedBefore=fs.existsSync(sessionFile);
    atomicWriteJson(sessionFile,value);
    if(!existedBefore){
      pruneOldSessions(sessionsDir,sessionFile);
    }
  }
  atomicWriteJson(path.join(root,RUNTIME_FILE),value);
  return value;
}

export function readRuntimeStatus(baseDir,{conversationId=null}={}){
  try{
    const root=path.resolve(baseDir),rootStat=fs.lstatSync(root);
    if(rootStat.isSymbolicLink()||!rootStat.isDirectory())return null;
    if(typeof conversationId==='string'&&conversationId.trim()){
      const convHash=sha256(conversationId);
      const sessionTarget=path.join(root,SESSIONS_DIR,convHash+'.json');
      if(fs.existsSync(sessionTarget)){
        return parseRuntimeRecord(sessionTarget);
      }
      return null;
    }
    const target=path.join(root,RUNTIME_FILE);
    return parseRuntimeRecord(target);
  }catch{return null}
}

export function listRuntimeSessions(baseDir,{limit=20}={}){
  try{
    const root=path.resolve(baseDir),sessionsDir=path.join(root,SESSIONS_DIR);
    const dirStat=fs.lstatSync(sessionsDir);
    if(dirStat.isSymbolicLink()||!dirStat.isDirectory())return [];
    const out=[];
    for(const name of fs.readdirSync(sessionsDir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n))){
      try{
        const rec=parseRuntimeRecord(path.join(sessionsDir,name));
        if(rec)out.push(rec);
      }catch{}
    }
    return out.sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at)).slice(0,Math.max(1,Math.min(50,limit)));
  }catch{return []}
}
