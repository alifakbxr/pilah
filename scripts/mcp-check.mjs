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

export function inspectMcpContract({config,initialize,listedTools,schemaProfile='standard',expectedProtocol=PROTOCOL}={}){
  const errors=[];
  const server=config?.mcpServers?.pilah;
  if(!server||server.command!=='node'||!Array.isArray(server.args)||server.args.length!==1||
     !(server.args[0]==='${PLUGIN_ROOT}/src/mcp.mjs'||server.args[0]==='src/mcp.mjs')){
    errors.push('plugin_mcp_config_invalid');
  }
  const advertised=Array.isArray(listedTools)?listedTools:[];
  const names=advertised.map(x=>x?.name).filter(x=>typeof x==='string');
  const duplicates=names.filter((name,index)=>names.indexOf(name)!==index);
  const missing=EXPECTED.filter(name=>!names.includes(name));
  const unknown=names.filter(name=>!EXPECTED.includes(name));
  if(!initialize||initialize.error||initialize.result?.protocolVersion!==expectedProtocol)errors.push('mcp_initialize_failed');
  if(!listedTools)errors.push('tools_list_failed');
  if(missing.length)errors.push('expected_tools_missing');
  if(duplicates.length)errors.push('duplicate_tool_names');
  const configured=server?.tools&&typeof server.tools==='object'?server.tools:{};
  const eager=Object.entries(configured).filter(([,v])=>v?.eager===true).map(([name])=>name);
  const configuredUnknown=Object.keys(configured).filter(name=>!EXPECTED.includes(name));
  const eagerMissing=eager.filter(name=>!names.includes(name));
  if(eagerMissing.length)errors.push('configured_eager_tool_not_advertised');
  if(!eager.includes('pilah_context'))errors.push('pilah_context_not_configured_eager');
  if(configuredUnknown.length)errors.push('unrecognized_configured_tools');
  const schemas=advertised.map(tool=>({name:tool.name,bytes:Buffer.byteLength(JSON.stringify(tool.inputSchema||{}),'utf8')}));
  return {
    schema:'pilah-local-mcp-contract-v1',
    status:errors.length?'failed':'passed',
    scope:'local_stdio_contract_only',
    schema_profile:schemaProfile==='minimal'?'minimal':'standard',
    server_configured:!!server,
    protocol:{requested:expectedProtocol,negotiated:initialize?.result?.protocolVersion||null},
    server_info:initialize?.result?.serverInfo||null,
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
    errors,
    note:'A passing local stdio contract does not prove Antigravity registered, exposed, selected, or invoked these tools.'
  };
}

function runProtocolProbe({root,config,exec,env,protocol}){
  let isolatedHome;
  try{
    const mcpPath=path.join(root,'src','mcp.mjs');
    isolatedHome=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-mcp-check-'));
    const isolatedData=path.join(isolatedHome,'data');
    const isolatedEnv={...env,HOME:isolatedHome,USERPROFILE:isolatedHome,
      APPDATA:path.join(isolatedHome,'AppData','Roaming'),
      XDG_CONFIG_HOME:path.join(isolatedHome,'.config'),XDG_DATA_HOME:path.join(isolatedHome,'.local','share'),
      PILAH_DATA_DIR:isolatedData,A2A_DATA_DIR:isolatedData,VERIFYKIT_DATA_DIR:isolatedData,PLUGIN_DATA:isolatedData,
      ANTIGRAVITY_APP_DATA_DIR:path.join(isolatedHome,'.antigravity'),
      ANTIGRAVITY_CONVERSATION_ID:undefined};
    const input=[
      JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:protocol,capabilities:{},clientInfo:{name:'pilah-local-contract-check',version:'1'}}}),
      JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'}),
      JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list',params:{}})
    ].join('\n')+'\n';
    const result=exec(process.execPath,[mcpPath],{cwd:root,input,encoding:'utf8',env:isolatedEnv,windowsHide:true,timeout:15000,maxBuffer:256*1024});
    if(result.error||result.status!==0)return {protocol,status:'failed',errors:[result.error?.code==='ETIMEDOUT'?'mcp_process_timeout':'mcp_process_failed']};
    const messages=parseJsonLines(result.stdout);
    if(!messages)return {protocol,status:'failed',errors:['invalid_jsonrpc_output']};
    const initialize=messages.find(x=>x.id===1);
    const listed=messages.find(x=>x.id===2);
    return {protocol,...inspectMcpContract({config,initialize,listedTools:listed?.result?.tools,schemaProfile:env.PILAH_MCP_SCHEMA_PROFILE,expectedProtocol:protocol})};
  }catch{
    return {protocol,status:'blocked',errors:['mcp_process_unavailable']};
  }finally{
    if(isolatedHome)try{fs.rmSync(isolatedHome,{recursive:true,force:true})}catch{}
  }
}

export function runMcpCheck({root=ROOT,exec=spawnSync,env=process.env}={}){
  let config;
  try{
    const file=path.join(root,'mcp_config.json'),stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>64*1024)throw Error('invalid config file');
    config=JSON.parse(fs.readFileSync(file,'utf8'));
  }catch{
    return {schema:'pilah-local-mcp-contract-v1',status:'blocked',scope:'local_stdio_contract_only',
      errors:['plugin_mcp_config_unavailable'],host_registry:'not_tested',live_agent_selection:'not_tested'};
  }
  const probes=SUPPORTED_PROTOCOLS.map(protocol=>runProtocolProbe({root,config,exec,env,protocol}));
  const preferred=probes.find(x=>x.protocol===PROTOCOL)||probes[0];
  const failures=probes.filter(x=>x.status!=='passed');
  return {
    ...preferred,
    status:failures.length?'failed':'passed',
    protocol_matrix:probes.map(x=>({protocol:x.protocol,status:x.status,errors:x.errors||[]})),
    supported_protocols:SUPPORTED_PROTOCOLS,
    protocol_matrix_passed:probes.length-failures.length,
    protocol_matrix_total:probes.length,
    errors:[...new Set(failures.flatMap(x=>x.errors||[]))],
    note:'A passing local protocol matrix proves only local stdio compatibility; it does not prove Antigravity registered, exposed, selected, or invoked these tools.'
  };
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const report=runMcpCheck();
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
  if(report.status==='failed')process.exitCode=1;
  if(report.status==='blocked')process.exitCode=2;
}
