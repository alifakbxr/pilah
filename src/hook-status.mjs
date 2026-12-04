import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {sha256} from './security.mjs';

const FILE='skill-guidance-status.json';
const MAX_BYTES=8*1024;
const STATUSES=new Set(['disabled','insufficient_context','workspace_unavailable','no_recommendation','already_shown','recommended','error']);

export function writeSkillGuidanceStatus(baseDir,{status='error',conversationId=null,skills=[]}={}){
 if(!STATUSES.has(status))status='error';
 const root=path.resolve(baseDir);
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 const rootStat=fs.lstatSync(root);
 if(rootStat.isSymbolicLink()||!rootStat.isDirectory())throw Error('Unsafe status directory');
 const target=path.join(root,FILE),temp=target+'.'+process.pid+'.'+randomUUID()+'.tmp';
 const value={schema:'pilah-skill-guidance-status-v1',status,
  conversation_hash:typeof conversationId==='string'?sha256(conversationId):null,
  skills:Array.isArray(skills)?skills.filter(x=>typeof x==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*(?::[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(x)).slice(0,2):[],
  updated_at:new Date().toISOString()};
 const bytes=Buffer.from(JSON.stringify(value)+'\n');
 if(bytes.length>MAX_BYTES)throw Error('Status record exceeds limit');
 let fd=null;
 try{
  try{const st=fs.lstatSync(target);if(st.isSymbolicLink()||!st.isFile()||st.size>MAX_BYTES)throw Error('Unsafe status file')}catch(e){if(e.code!=='ENOENT')throw e}
  fd=fs.openSync(temp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0),0o600);
  fs.writeFileSync(fd,bytes);fs.closeSync(fd);fd=null;fs.renameSync(temp,target);
 }finally{if(fd!==null)fs.closeSync(fd);try{fs.unlinkSync(temp)}catch{}}
 return value;
}

export function readSkillGuidanceStatus(baseDir){
 try{
  const root=path.resolve(baseDir),rootStat=fs.lstatSync(root);
  if(rootStat.isSymbolicLink()||!rootStat.isDirectory())return null;
  const target=path.join(root,FILE),stat=fs.lstatSync(target);
  if(stat.isSymbolicLink()||!stat.isFile()||stat.size>MAX_BYTES)return null;
  const value=JSON.parse(fs.readFileSync(target,'utf8'));
  if(value?.schema!=='pilah-skill-guidance-status-v1'||!STATUSES.has(value.status)||typeof value.updated_at!=='string')return null;
  return {status:value.status,skills:Array.isArray(value.skills)?value.skills.slice(0,2):[],updated_at:value.updated_at};
 }catch{return null}
}
