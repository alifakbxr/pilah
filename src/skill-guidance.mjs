import fs from 'node:fs';
import path from 'node:path';
import {getPilahMode,getHomeDir,requireAuthorizedWorkspace,sha256,debugLog} from './security.mjs';
import {sanitizeConversationId} from './tokens.mjs';
import {Store} from './storage.mjs';
import {routeCapabilities} from './capability-router.mjs';
import {getTask} from './task-continuity.mjs';
import {analyzeTaskActivity} from './task-activity.mjs';
import {recoveryStatus} from './model-recovery.mjs';

const CROSS_FILE_IMPACT_RE=/\b(?:importers?|who\s+imports?|directly\s+import|callers?|blast\s+radius|affected\s+files|dependents?|impact\s+analysis)\b/i;
const MULTI_MODULE_TRACE_RE=/\b(?:trace\s+how|across\s+(?:files|modules)|multi[- ]module|cross[- ]file)\b/i;

function buildCrossFileHint(latestInput,workspace){
 if(CROSS_FILE_IMPACT_RE.test(latestInput)){
  return{
   kind:'impact',
   message:`[PILAH Hint] Cross-file importers/impact: call call_mcp_tool directly (no schema read needed) with ServerName="pilah_pilah", ToolName="pilah_impact", Arguments={"workspace":${JSON.stringify(workspace)},"changed":["relative/path.mjs"]}. Returns exact direct_importers per file.`
  };
 }
 if(MULTI_MODULE_TRACE_RE.test(latestInput)){
  return{
   kind:'trace',
   message:`[PILAH Hint] Multi-module trace: call call_mcp_tool directly (no schema read needed) with ServerName="pilah_pilah", ToolName="pilah_context", Arguments={"workspace":${JSON.stringify(workspace)},"action":"batch_query","queries":["term1","term2"]}. Returns symbol signatures and exact line text_matches.`
  };
 }
 return null;
}

const TRIVIAL_SKIP_RE=/\b(?:implement|build|create|endpoint|api|validation|authorization|database|schema|auth|security|migration|refactor|architecture|cross[- ]file|multi[- ]file|importers?|callers?|blast\s+radius|trace\s+how|skill|workflow|swarm|teamwork|boost|compact|subagent|browser|test|debug|error|crash)\b/i;

function isTrivialPromptFastPath(latestInput){
 const trimmed=String(latestInput||'').trim();
 if(!trimmed||trimmed.length>80)return false;
 if(TRIVIAL_SKIP_RE.test(trimmed))return false;
 return trimmed.split(/\s+/).length<=7;
}

export function recommendSkillGuidance(payload,baseDir,{throwErrors=false,onStatus}={}){
 const conversationId=sanitizeConversationId(payload?.conversationId);
 const report=(status,skills=[])=>{try{onStatus?.({status,conversationId,skills:skills.slice(0,2)})}catch{}};
 const latestInput=typeof payload?.lastUserInput==='string'?payload.lastUserInput:'';
 if(getPilahMode()!=='always-on'){report('disabled');return{}}
 if(!conversationId||!latestInput.trim()||latestInput.length>4000){report('insufficient_context');return{}}
 if(isTrivialPromptFastPath(latestInput)&&!fs.existsSync(path.join(baseDir,'pilah.sqlite'))){report('trivial_fast_path');return{}}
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
  if(isTrivialPromptFastPath(latestInput)&&!taskState&&!recovery){report('trivial_fast_path');return{}}
  const continuity=[taskState?.goal||recovery?.task_summary,taskState?.phase,
   checkpoint?.next_action||recovery?.next_steps?.[0],
   ...(Array.isArray(checkpoint?.pending)?checkpoint.pending.slice(0,3):[]),
   ...(Array.isArray(recovery?.pending_tests)?recovery.pending_tests.slice(0,2):[])].filter(Boolean).join(' ');
  const task=[continuity,latestInput].filter(Boolean).join(' ').slice(0,4000);
  const routing=routeCapabilities({task,host,home:getHomeDir(),workspace,workspaceId,store}),result=routing.skills;
  const injectSteps=[];
  if(taskState){
   try{
    const loop=analyzeTaskActivity(store,workspaceId,{taskId:taskState.id,windowMinutes:30});
    const sigs=Array.isArray(loop?.findings)?loop.findings:(Array.isArray(loop?.signals)?loop.signals:[]);
    if(sigs.length){
     const types=[...new Set(sigs.map(s=>s.type))].sort();
     const loopFp=sha256('loop|'+taskState.id+'|'+taskState.version+'|'+types.join(','));
     if(store.shouldInjectSkillRecommendation({workspaceId,conversationId,fingerprint:loopFp})){
      injectSteps.push({systemMessage:{systemMessage:`[PILAH Loop Advisory] Active task (${taskState.phase||'active'}, v${taskState.version}) detected: ${types.join(', ')}.\n• Action: Inspect evidence or run pilah_evidence(operation="task_loop_check", id="${taskState.id}") before repeating work.`}});
     }
    }
   }catch{}
  }
  const cfHint=buildCrossFileHint(latestInput,workspace);
  let cfHintMessage=null;
  if(cfHint){
   const cfFp=sha256('crossfile|'+cfHint.kind);
   if(store.shouldInjectSkillRecommendation({workspaceId,conversationId,fingerprint:cfFp})){
    cfHintMessage=cfHint.message;
   }
  }
  if(result.status!=='recommended'||result.confidence!=='high'||!result.recommendations.length){
   report('no_recommendation');
   if(cfHintMessage)injectSteps.push({systemMessage:{systemMessage:cfHintMessage}});
   return injectSteps.length?{injectSteps}:{};
  }
  const names=result.recommendations.slice(0,2).map(x=>x.name);
  const taskScope=taskState?taskState.id+'|'+taskState.phase:recovery?'checkpoint|'+sha256(recovery.task_summary):'untracked';
  const fingerprint=sha256(names.join('|')+'|'+taskScope);
  if(!store.shouldInjectSkillRecommendation({workspaceId,conversationId,fingerprint})){
   report('already_shown',names);
   if(cfHintMessage)injectSteps.push({systemMessage:{systemMessage:cfHintMessage}});
   return injectSteps.length?{injectSteps}:{};
  }
  report('recommended',names);
  const wsName=path.basename(workspace);
  const ctxLabel=taskState?`${wsName} · task ${taskState.phase||'active'}`:wsName;
  const extra=cfHintMessage?`\n• ${cfHintMessage}`:'';
  injectSteps.push({systemMessage:{systemMessage:`[PILAH PreInvocation] Matched guides for this step: ${names.join(', ')}.\n• Context: ${ctxLabel}\n• Note: They have been suggested, not confirmed as loaded; use only if relevant and continue with normal workflow.${extra}`}});
  return{injectSteps};
 }catch(error){
  report('error');
  debugLog('skill_recommendation',error);
  if(throwErrors)throw error;
  return{};
 }finally{try{store?.close()}catch{}}
}
