#!/usr/bin/env node
// Isolated local MCP contract probe. It does not inspect or mutate Antigravity
// registries, permissions, plugin settings, or live IDE sessions.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const ROOT=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const EXPECTED=['pilah_context','pilah_impact','pilah_verify','pilah_evidence'];
export const MODERN_PROTOCOL='2026-07-28';
const PROTOCOL='2024-11-05';
export const SUPPORTED_PROTOCOLS=['2024-10-07','2024-11-05','2025-03-26','2025-06-18','2025-11-25'];

function parseJsonLines(raw){
  const rows=[];
  for(const line of String(raw||'').split(/\r?\n/)){
    if(!line.trim())continue;
    try{rows.push(JSON.parse(line))}catch{return null}
  }
  return rows;
}
function isolatedEnvironment(env){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-mcp-check-'));
  const data=path.join(home,'data');
  return {
    home,data,
    env:{...env,HOME:home,USERPROFILE:home,APPDATA:path.join(home,'AppData','Roaming'),
      XDG_CONFIG_HOME:path.join(home,'.config'),XDG_DATA_HOME:path.join(home,'.local','share'),
      PILAH_DATA_DIR:data,PLUGIN_DATA:data,
      ANTIGRAVITY_APP_DATA_DIR:path.join(home,'.antigravity'),ANTIGRAVITY_CONVERSATION_ID:undefined}
  };
}
function verifyConfig(config){
  const server=config?.mcpServers?.pilah;
  return !!server&&server.command==='node'&&Array.isArray(server.args)&&server.args.length===1&&
    (server.args[0]==='${PLUGIN_ROOT}/src/mcp.mjs'||server.args[0]==='src/mcp.mjs')&&
    (!server.env||typeof server.env==='object'&&!Array.isArray(server.env))&&
    server.env?.PILAH_MCP_SCHEMA_PROFILE==='minimal';
}
function inspectTools({config,listedTools,schemaProfile='standard',protocol,serverInfo}={}){
  const errors=[];
  if(!verifyConfig(config))errors.push('plugin_mcp_config_invalid');
  const advertised=Array.isArray(listedTools)?listedTools:[];
  const names=advertised.map(x=>x?.name).filter(x=>typeof x==='string');
  const duplicates=names.filter((name,index)=>names.indexOf(name)!==index);
  const missing=EXPECTED.filter(name=>!names.includes(name));
  const unknown=names.filter(name=>!EXPECTED.includes(name));
  if(!listedTools)errors.push('tools_list_failed');
  if(missing.length)errors.push('expected_tools_missing');
  if(duplicates.length)errors.push('duplicate_tool_names');
  const configured=config?.mcpServers?.pilah?.tools&&typeof config.mcpServers.pilah.tools==='object'?config.mcpServers.pilah.tools:{};
  const eager=Object.entries(configured).filter(([,v])=>v?.eager===true).map(([name])=>name);
  const configuredUnknown=Object.keys(configured).filter(name=>!EXPECTED.includes(name));
  const eagerMissing=eager.filter(name=>!names.includes(name));
  if(eagerMissing.length)errors.push('configured_eager_tool_not_advertised');
  if(eager.length)errors.push('unexpected_eager_tools');
  if(configuredUnknown.length)errors.push('unrecognized_configured_tools');
  const schemas=advertised.map(tool=>({name:tool.name,bytes:Buffer.byteLength(JSON.stringify(tool.inputSchema||{}),'utf8')}));
  return {
    schema:'pilah-local-mcp-contract-v2',
    status:errors.length?'failed':'passed',
    scope:'local_stdio_contract_only',
    schema_profile:schemaProfile==='minimal'?'minimal':'standard',
    server_configured:verifyConfig(config),
    protocol:{requested:protocol,negotiated:protocol},
    server_info:serverInfo||null,
    advertised_tools:names,
    missing_expected_tools:missing,
    duplicate_tool_names:[...new Set(duplicates)],
    unexpected_tools:unknown,
    eager_tools:eager,
    lazy_tools:names.filter(name=>!eager.includes(name)),
    eager_tools_missing_from_server:eagerMissing,
    unrecognized_configured_tools:configuredUnknown,
    schema_bytes:{total:Buffer.byteLength(JSON.stringify(advertised),'utf8'),per_tool:schemas},
    host_registry:'not_tested',
    live_agent_selection:'not_tested',
    errors
  };
}

export function inspectMcpContract({config,initialize,listedTools,schemaProfile='standard',expectedProtocol=PROTOCOL}={}){
  const report=inspectTools({config,listedTools,schemaProfile,protocol:expectedProtocol,serverInfo:initialize?.result?.serverInfo});
  if(!initialize||initialize.error||initialize.result?.protocolVersion!==expectedProtocol){
    report.errors.push('mcp_initialize_failed');report.status='failed';
  }
  return {...report,protocol_era:'legacy'};
}

export function inspectModernMcpContract({config,discover,listedTools,schemaProfile='standard'}={}){
  const result=discover?.result;
  const report=inspectTools({config,listedTools:Array.isArray(listedTools)?listedTools:listedTools?.tools,schemaProfile,protocol:MODERN_PROTOCOL,
    serverInfo:result?._meta?.['io.modelcontextprotocol/serverInfo']});
  const errors=report.errors;
  if(!result||discover?.error||result.resultType!=='complete')errors.push('mcp_discovery_failed');
  if(!Array.isArray(result?.supportedVersions)||!result.supportedVersions.includes(MODERN_PROTOCOL))errors.push('modern_protocol_not_advertised');
  if(!result?.capabilities?.tools||!result?.capabilities?.resources)errors.push('modern_capabilities_incomplete');
  if(!result?._meta?.['io.modelcontextprotocol/serverInfo'])errors.push('modern_server_identity_missing');
  if(!Number.isSafeInteger(result?.ttlMs)||result.ttlMs<0||!['public','private'].includes(result?.cacheScope))errors.push('modern_discovery_cache_hints_invalid');
  if(!Number.isSafeInteger(listedTools?.ttlMs)||listedTools.ttlMs<0||!['public','private'].includes(listedTools?.cacheScope))errors.push('modern_list_cache_hints_invalid');
  if(discover?.result?.resultType!=='complete'||listedTools?.resultType!=='complete')errors.push('modern_result_type_missing');
  report.errors=[...new Set(errors)];
  report.status=report.errors.length?'failed':'passed';
  return {...report,protocol_era:'modern',supported_versions:result?.supportedVersions||[]};
}

function runLegacyProbe({root,config,exec,env,protocol}){
  let isolated;
  try{
    const mcpPath=path.join(root,'src','mcp.mjs');
    isolated=isolatedEnvironment(env);
    const input=[
      JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:protocol,capabilities:{},clientInfo:{name:'pilah-local-contract-check',version:'1'}}}),
      JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'}),
      JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}})
    ].join('\n')+'\n';
    const result=exec(process.execPath,[mcpPath],{cwd:root,input,encoding:'utf8',env:isolated.env,windowsHide:true,timeout:15000,maxBuffer:256*1024});
    if(result.error||result.status!==0)return {protocol_version:protocol,status:'failed',errors:[result.error?.code==='ETIMEDOUT'?'mcp_process_timeout':'mcp_process_failed']};
    const messages=parseJsonLines(result.stdout);
    if(!messages)return {protocol_version:protocol,status:'failed',errors:['invalid_jsonrpc_output']};
    const initialize=messages.find(x=>x.id===1),listed=messages.find(x=>x.id===2);
    return {...inspectMcpContract({config,initialize,listedTools:listed?.result?.tools,schemaProfile:env.PILAH_MCP_SCHEMA_PROFILE,expectedProtocol:protocol}),protocol_version:protocol};
  }catch{return {protocol_version:protocol,status:'blocked',errors:['mcp_process_unavailable']}}
  finally{if(isolated)try{fs.rmSync(isolated.home,{recursive:true,force:true})}catch{}}
}

function runModernProbe({root,config,exec,env}){
  let isolated;
  try{
    const mcpPath=path.join(root,'src','mcp.mjs');
    isolated=isolatedEnvironment(env);
    const meta={
      'io.modelcontextprotocol/protocolVersion':MODERN_PROTOCOL,
      'io.modelcontextprotocol/clientInfo':{name:'pilah-local-contract-check',version:'1'},
      'io.modelcontextprotocol/clientCapabilities':{}
    };
    const input=[
      JSON.stringify({jsonrpc:'2.0',id:1,method:'server/discover',params:{_meta:meta}}),
      JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{_meta:meta}})
    ].join('\n')+'\n';
    const result=exec(process.execPath,[mcpPath],{cwd:root,input,encoding:'utf8',env:isolated.env,windowsHide:true,timeout:15000,maxBuffer:256*1024});
    if(result.error||result.status!==0)return {protocol_version:MODERN_PROTOCOL,status:'failed',errors:[result.error?.code==='ETIMEDOUT'?'mcp_process_timeout':'mcp_process_failed']};
    const messages=parseJsonLines(result.stdout);
    if(!messages)return {protocol_version:MODERN_PROTOCOL,status:'failed',errors:['invalid_jsonrpc_output']};
    const discover=messages.find(x=>x.id===1),listed=messages.find(x=>x.id===2);
    return {...inspectModernMcpContract({config,discover,listedTools:listed?.result,schemaProfile:env.PILAH_MCP_SCHEMA_PROFILE}),protocol_version:MODERN_PROTOCOL};
  }catch{return {protocol_version:MODERN_PROTOCOL,status:'blocked',errors:['mcp_process_unavailable']}}
  finally{if(isolated)try{fs.rmSync(isolated.home,{recursive:true,force:true})}catch{}}
}

export function runMcpCheck({root=ROOT,exec=spawnSync,env=process.env}={}){
  let config;
  try{
    const file=path.join(root,'mcp_config.json'),stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>64*1024)throw Error('invalid config file');
    config=JSON.parse(fs.readFileSync(file,'utf8'));
  }catch{
    return {schema:'pilah-local-mcp-contract-v2',status:'blocked',scope:'local_stdio_contract_only',
      errors:['plugin_mcp_config_unavailable'],host_registry:'not_tested',live_agent_selection:'not_tested'};
  }
  const serverEnv=config?.mcpServers?.pilah?.env||{};
  const configuredEnv={...serverEnv,...env,
    PILAH_MCP_SCHEMA_PROFILE:env.PILAH_MCP_SCHEMA_PROFILE??serverEnv.PILAH_MCP_SCHEMA_PROFILE};
  const modern=runModernProbe({root,config,exec,env:configuredEnv});
  const legacy=SUPPORTED_PROTOCOLS.map(protocol=>runLegacyProbe({root,config,exec,env:configuredEnv,protocol}));
  const probes=[modern,...legacy];
  const failures=probes.filter(x=>x.status!=='passed');
  return {
    ...modern,
    status:failures.length?'failed':'passed',
    protocol_matrix:probes.map(x=>({protocol:x.protocol_version||x.protocol,era:x.protocol_era||'legacy',status:x.status,errors:x.errors||[]})),
    supported_protocols:[MODERN_PROTOCOL,...SUPPORTED_PROTOCOLS],
    protocol_matrix_passed:probes.length-failures.length,
    protocol_matrix_total:probes.length,
    errors:[...new Set(failures.flatMap(x=>x.errors||[]))],
    note:'A passing local stdio protocol matrix proves only source-level compatibility; it does not prove Antigravity registered, exposed, selected, or invoked these tools. The compact schema omits only constraints enforced by the server-side validator.'
  };
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const report=runMcpCheck();
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(report.status==='failed')process.exitCode=1;
  if(report.status==='blocked')process.exitCode=2;
}
