import path from 'node:path';
import {getPilahMode,getHomeDir,requireAuthorizedWorkspace,debugLog} from './security.mjs';
import {Store} from './storage.mjs';
import {identifySkillFile} from './skill-catalog.mjs';

// This script observes successful, complete reads of Skill files from supported host tool names.
// Antigravity's documented payload does not include hookEventName, so validate
// the event when supplied but rely on the hook registration when it is absent.
// Learn only from successful, un-ranged reads of a validated Skill manifest.
export function recordObservedSkillUse(payload,baseDir){
 if(getPilahMode()!=='always-on')return false;
 const eventName=payload?.hookEventName||payload?.hook_event_name;
 if((eventName&&eventName!=='PostToolUse')||payload?.error)return false;
 const call=payload?.toolCall,args=call?.args;
 if(!['read_file','view_file'].includes(call?.name)||!args||typeof args!=='object'||Array.isArray(args))return false;
 if(args.IsSkillFile!==true||args.StartLine!=null||args.EndLine!=null)return false;
 const filePath=args.AbsolutePath;
 if(typeof filePath!=='string'||filePath.length>4096||!path.isAbsolute(filePath))return false;
 const candidates=[...(Array.isArray(payload?.workspacePaths)?payload.workspacePaths:[]),payload?.cwd]
  .filter(value=>typeof value==='string'&&value.length<=1024&&path.isAbsolute(value)).slice(0,33);
 let workspace=null;
 for(const candidate of candidates){try{workspace=requireAuthorizedWorkspace(candidate);break}catch{}}
 if(!workspace)return false;
 const transcriptPath=typeof payload?.transcriptPath==='string'?payload.transcriptPath.replaceAll(String.fromCharCode(92),'/').toLowerCase():'';
 const host=transcriptPath.includes('/antigravity-cli/')?'cli':transcriptPath.includes('/antigravity-ide/')?'ide':'app';
 const skill=identifySkillFile({filePath,home:getHomeDir(),workspace,host});
 if(!skill)return false;
 let store;
 try{
  store=new Store(baseDir);
  const workspaceId=store.register(workspace);
  store.recordSkillUsage({workspaceId,skillName:skill.name,source:skill.source,observationEvidence:'host_observed_full_read'});
  return true;
 }catch(error){debugLog('skill_usage_observation',error);return false}
 finally{try{store?.close()}catch{}}
}
