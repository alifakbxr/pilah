import path from 'node:path';
import {getPilahMode,getHomeDir,requireAuthorizedWorkspace,sha256,debugLog} from './security.mjs';
import {sanitizeConversationId} from './tokens.mjs';
import {Store} from './storage.mjs';
import {routeCapabilities} from './capability-router.mjs';
import {getTask} from './task-continuity.mjs';
import {recoveryStatus} from './model-recovery.mjs';

export function recommendSkillGuidance(payload,baseDir,{throwErrors=false,onStatus}={}){
 const conversationId=sanitizeConversationId(payload?.conversationId);
 const report=(status,skills=[])=>{try{onStatus?.({status,conversationId,skills:skills.slice(0,2)})}catch{}};
 const latestInput=typeof payload?.lastUserInput==='string'?payload.lastUserInput:'';
 if(getPilahMode()!=='always-on'){report('disabled');return{}}
 if(!conversationId||!latestInput.trim()||latestInput.length>4000){report('insufficient_context');return{}}
 const candidates=[...(Array.isArray(payload?.workspacePaths)?payload.workspacePaths:[]),...(typeof payload?.cwd==='string'?[payload.cwd]:[])].filter(x=>typeof x==='string'&&x.length<=1024&&path.isAbsolute(x)).slice(0,33);
 let workspace=null;
 for(const candidate of candidates){try{workspace=requireAuthorizedWorkspace(candidate);break}catch{}}
 if(!workspace){report('workspace_unavailable');return{}}
 const transcriptPath=typeof payload?.transcriptPath==='string'?payload.transcriptPath.replaceAll(String.fromCharCode(92),'/').toLowerCase():'';
 const raw=payload?.hostSurface||process.env.PILAH_HOST_SURFACE||'';
 const host=['app','cli','ide'].includes(raw)?raw:transcriptPath.includes('/antigravity-cli/')?'cli':transcriptPath.includes('/antigravity-ide/')?'ide':'app';
 let store;
 try{
  store=new Store(baseDir);
  const workspaceId=store.register(workspace);
  const saved=getTask(store,workspaceId,{conversationId});
  const taskState=saved.status==='found'?saved.task:null;
  const checkpoint=taskState?.latest_checkpoint;
  const recovery=taskState?null:recoveryStatus(store,workspaceId,{conversationId}).checkpoint;
  const continuity=[taskState?.goal||recovery?.task_summary,taskState?.phase,
   checkpoint?.next_action||recovery?.next_steps?.[0],
   ...(Array.isArray(checkpoint?.pending)?checkpoint.pending.slice(0,3):[]),
   ...(Array.isArray(recovery?.pending_tests)?recovery.pending_tests.slice(0,2):[])].filter(Boolean).join(' ');
  const task=[continuity,latestInput].filter(Boolean).join(' ').slice(0,4000);
  const routing=routeCapabilities({task,host,home:getHomeDir(),workspace,workspaceId,store}),result=routing.skills;
  if(result.status!=='recommended'||result.confidence!=='high'||!result.recommendations.length){report('no_recommendation');return{}}
  const names=result.recommendations.slice(0,2).map(x=>x.name);
  const taskScope=taskState?taskState.id+'|'+taskState.phase:recovery?'checkpoint|'+sha256(recovery.task_summary):'untracked';
  const fingerprint=sha256(names.join('|')+'|'+taskScope);
  if(!store.shouldInjectSkillRecommendation({workspaceId,conversationId,fingerprint})){report('already_shown',names);return{}}
  report('recommended',names);
  return{injectSteps:[{systemMessage:{systemMessage:'PILAH found project guides that may help with this step: '+names.join(', ')+'. Consider them only if they are available and relevant. They have been suggested, not confirmed as loaded; continue with the project’s normal workflow.'}}]};
 }catch(error){
  report('error');
  debugLog('skill_recommendation',error);
  if(throwErrors)throw error;
  return{};
 }finally{try{store?.close()}catch{}}
}
