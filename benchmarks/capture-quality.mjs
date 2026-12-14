// Private, fail-closed classification for captured Antigravity A/B runs.
// Raw errors, stderr, prompts, paths and commands must never leave this module.
import {createHash} from 'node:crypto';
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const ERROR_TYPES=Object.freeze([
  [/individual quota reached|quota (?:exhausted|exceeded|depleted|reached)|quota.exceeded|insufficient (?:ai )?credits/i,'provider_quota'],
  [/(?:\b429\b|rate.limit(?:ed)?|too many requests|resource_exhausted)/i,'provider_rate_limit'],
  [/no capacity available|\b503\b|overloaded|service unavailable|capacity exhausted/i,'provider_capacity'],
  [/a tool required the .* permission|auto.denied|permission check failed|permission denied|permissions? denied|\b403\b/i,'permission_denied'],
  [/(?:timeout|timed out|\betimedout\b)/i,'timeout'],
  [/invalid model selection|model unavailable|unsupported model/i,'invalid_model'],
  [/(?:\beconnreset\b|\beconnrefused\b|\benotfound\b|\beai_again\b|socket hang up|fetch failed|network error|tls handshake|epipe)/i,'network_error'],
  [/(?:tool execution failed|tool_execution_error|command failed with exit code)/i,'tool_execution_error'],
]);
export const RETRYABLE_INFRA_ERRORS=new Set(['provider_capacity','provider_rate_limit','network_error','timeout']);
export function extractErrorId(value) {
  let message='';
  if(typeof value==='string')message=value;
  else if(object(value))message=[value.error_id,value.errorId,value.request_id,value.requestId,value.trace_id,value.message,value.code].filter(x=>typeof x==='string'||typeof x==='number').join(' ');
  const m=message.match(/(?:error[_\s-]?id|request[_\s-]?id|trace[_\s-]?id)\s*[:=]\s*([A-Za-z0-9._:-]{6,80})/i);
  return m?m[1]:null;
}
export function classifyCapturedError(value) {
  let message='';
  if(typeof value==='string')message=value;
  else if(object(value))message=[value.code,value.message].filter(x=>typeof x==='string'||typeof x==='number').join(' ');
  if(!message.trim())return null;
  for(const [pattern,category] of ERROR_TYPES)if(pattern.test(message.slice(0,8192)))return category;
  return 'other_error';
}
const toolFailed=info=>Boolean(info?.error||info?.isError===true);
export function captureQuality(events,result,officialUsage,{stderr=null}={}) {
  const steps=new Map();
  let errorMessageSteps=0;
  for(let i=0;i<events.length;i++){
    const event=events[i],step=event?.step_update;
    if(event?.event!=='step_update'||!object(step))continue;
    if(step.step_type==='error_message'){errorMessageSteps++;continue}
    if(step.step_type!=='tool')continue;
    const key=String(step.conversation_id||'')+':'+String(step.step_index??'event-'+i);
    const prev=steps.get(key)||{state:'ACTIVE',everFailed:false};
    const state=step.state==='ERROR'?'ERROR':step.state==='DONE'?'DONE':'ACTIVE';
    steps.set(key,{
      state:state==='ACTIVE'?prev.state:state,
      failedNow:state==='ACTIVE'?prev.failedNow:state==='ERROR'||toolFailed(step.tool_info),
      everFailed:prev.everFailed||state==='ERROR'||toolFailed(step.tool_info),
      info:object(step.tool_info)?step.tool_info:prev.info||{},
      name:typeof step.tool_name==='string'&&step.tool_name?step.tool_name:
        typeof step.tool_info?.name==='string'?step.tool_info.name:prev.name||'',
    });
  }
  let completedCalls=0,fatalErrors=0,recoveredErrors=0,unfinishedCalls=0;
  for(const step of steps.values()){
    if(step.state==='DONE')completedCalls++;
    if(step.state==='ACTIVE')unfinishedCalls++;
    if(step.failedNow)fatalErrors++;
    else if(step.everFailed)recoveredErrors++;
  }
  const deniedActionsCount=Array.isArray(result.denied_actions)?result.denied_actions.length:null;
  const responsePresent=typeof result.response==='string'&&result.response.trim().length>0;
  const terminalErrorCategory=classifyCapturedError(result.error);
  const stderrCaptured=typeof stderr==='string';
  const stderrErrorCategory=stderrCaptured?classifyCapturedError(stderr):null;
  const reasons=[];
  if(result.status!=='SUCCESS')reasons.push('terminal_not_success');
  if(!officialUsage||officialUsage.total_tokens===0)reasons.push('missing_or_zero_official_usage');
  if(!responsePresent)reasons.push('empty_response');
  if(deniedActionsCount===null)reasons.push('denied_actions_not_reported');
  else if(deniedActionsCount>0)reasons.push('denied_actions');
  if(!stderrCaptured)reasons.push('stderr_not_captured');
  else if(stderr.trim()&&stderrErrorCategory==='other_error')reasons.push('unclassified_stderr_output');
  if(terminalErrorCategory)reasons.push(terminalErrorCategory==='other_error'?'terminal_error':terminalErrorCategory);
  if(stderrErrorCategory&&stderrErrorCategory!=='other_error')reasons.push(stderrErrorCategory);
  if(fatalErrors)reasons.push('fatal_tool_errors');
  if(unfinishedCalls)reasons.push('unfinished_tool_steps');
  if(errorMessageSteps)reasons.push('error_message_steps');
const READ_TOOLS=new Set(['read_file','read_multiple_files','read_many_files','view_file','open_file']);
const WRITE_TOOLS=new Set(['write_file','edit_file','write_to_file','replace_file_content','multi_replace_file_content','apply_patch']);
const TERMINAL_TOOLS=new Set(['run_command','run_terminal_command','terminal','execute_command']);
const TASK_OPERATIONS=new Set(['task_start','task_checkpoint','task_status','task_handoff','task_context_capture','task_context_restore','task_loop_check']);
const digest=value=>createHash('sha256').update(String(value)).digest('hex');
function objectOrEmpty(value){
  if(value&&typeof value==='object'&&!Array.isArray(value))return value;
  if(typeof value==='string'&&value.length<=65536){try{const parsed=JSON.parse(value);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))return parsed}catch{}}
  return {};
}
function firstString(source,keys){
  for(const key of keys){const value=source?.[key];if(typeof value==='string'&&value.trim())return value.trim()}
  return null;
}
function continuityActivity(steps){
  const reads=[],writes=[],commands=[],taskOperations={};
  for(const operation of TASK_OPERATIONS)taskOperations[operation]=0;
  let readEvents=0,writeEvents=0,terminalEvents=0,terminalFailures=0,mcpCalls=0;
  for(const step of steps.values()){
    if(step.state==='ACTIVE')continue;
    const info=objectOrEmpty(step.info);
    const name=String(step.name||info.name||info.tool_name||info.toolName||'').toLowerCase();
    const params=objectOrEmpty(info.parameters||info.args||info.arguments||step.parameters);
    const failed=step.state==='ERROR'||Boolean(info.error||info.isError===true);
    if(READ_TOOLS.has(name)){
      readEvents++;
      const target=firstString(params,['TargetFile','targetFile','FilePath','filePath','file_path','AbsolutePath','absolute_path','path','Path','file']);
      if(target)reads.push(digest(target.replaceAll('\\','/').replace(/\/+/g,'/')));
    }else if(WRITE_TOOLS.has(name)){
      writeEvents++;
      const target=firstString(params,['TargetFile','targetFile','FilePath','filePath','file_path','AbsolutePath','absolute_path','path','Path','file']);
      if(target)writes.push(digest(target.replaceAll('\\','/').replace(/\/+/g,'/')));
    }else if(TERMINAL_TOOLS.has(name)){
      terminalEvents++;if(failed)terminalFailures++;
      const command=firstString(params,['CommandLine','commandLine','command','cmd','Command','script']);
      if(command)commands.push({hash:digest(command.trim().replace(/\s+/g,' ')),failed});
    }else if(name==='call_mcp_tool'){
      mcpCalls++;
      const server=firstString(params,['ServerName','server_name']);
      const tool=firstString(params,['ToolName','tool_name']);
      const args=objectOrEmpty(params.Arguments||params.arguments||params.ToolArguments||params.tool_arguments);
      const operation=firstString(args,['operation']);
      if(['pilah','pilah_pilah'].includes(server)&&tool==='pilah_evidence'&&TASK_OPERATIONS.has(operation))taskOperations[operation]++;
    }
  }
  const repeated=values=>values.length?values.length-new Set(values).size:null;
  const commandCounts=new Map();
  for(const command of commands){const entry=commandCounts.get(command.hash)||{count:0,failures:0};entry.count++;if(command.failed)entry.failures++;commandCounts.set(command.hash,entry)}
  return {
    file_read_events:readEvents,
    file_read_targets_observed:reads.length,
    unique_file_read_targets:reads.length?new Set(reads).size:null,
    repeated_file_read_events:repeated(reads),
    file_read_target_coverage:readEvents?Number((reads.length/readEvents).toFixed(3)):null,
    file_write_events:writeEvents,
    file_write_targets_observed:writes.length,
    unique_file_write_targets:writes.length?new Set(writes).size:null,
    repeated_file_write_events:repeated(writes),
    file_write_target_coverage:writeEvents?Number((writes.length/writeEvents).toFixed(3)):null,
    terminal_command_events:terminalEvents,
    terminal_command_texts_observed:commands.length,
    unique_terminal_commands:commands.length?new Set(commands.map(x=>x.hash)).size:null,
    repeated_terminal_command_events:repeated(commands.map(x=>x.hash)),
    terminal_command_failures:terminalFailures,
    repeated_failing_terminal_commands:[...commandCounts.values()].filter(x=>x.count>=3&&x.failures>=2).length,
    mcp_tool_events:mcpCalls,
    task_operations:taskOperations,
    task_operation_events:Object.values(taskOperations).reduce((sum,count)=>sum+count,0),
  };
}
  return {
    status:reasons.length===0?'mechanically_complete':'not_comparable',
    continuity_activity:continuityActivity(steps),
    reasons:[...new Set(reasons)],
    response_present:responsePresent,
    denied_actions_count:deniedActionsCount,
    stderr_captured:stderrCaptured,
    stderr_error_category:stderrErrorCategory,
    terminal_error_category:terminalErrorCategory,
    tool_calls:events.length?completedCalls:null,
    tool_errors:events.length?fatalErrors:null,
    tool_error_steps:fatalErrors,
    recovered_tool_errors:recoveredErrors,
    unfinished_tool_steps:unfinishedCalls,
    error_message_steps:errorMessageSteps,
  };
}
