import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {inspectMcpContract,inspectModernMcpContract,runMcpCheck,MODERN_PROTOCOL} from '../scripts/mcp-check.mjs';

const config={mcpServers:{pilah:{command:'node',args:['${PLUGIN_ROOT}/src/mcp.mjs'],env:{PILAH_MCP_SCHEMA_PROFILE:'minimal'}}}};
const tools=['pilah_context','pilah_impact','pilah_verify','pilah_evidence'].map(name=>({name,inputSchema:{type:'object',properties:{workspace:{type:'string'}}}}));
const initialize={result:{protocolVersion:'2024-11-05',serverInfo:{name:'pilah',version:'1.2.0'}}};

test('local MCP contract reports all expected tools as lazy-loaded',()=>{
 const report=inspectMcpContract({config,initialize,listedTools:tools});
 assert.equal(report.status,'passed');
 assert.deepEqual(report.advertised_tools,['pilah_context','pilah_impact','pilah_verify','pilah_evidence']);
 assert.deepEqual(report.eager_tools,[]);
 assert.deepEqual(report.lazy_tools,['pilah_context','pilah_impact','pilah_verify','pilah_evidence']);
 assert.equal(report.host_registry,'not_tested');
 assert.equal(report.live_agent_selection,'not_tested');
});

test('missing context tool is a failure, not a host-level diagnosis',()=>{
 const report=inspectMcpContract({config,initialize,listedTools:tools.slice(1)});
 assert.equal(report.status,'failed');
 assert.deepEqual(report.missing_expected_tools,['pilah_context']);
 assert.deepEqual(report.eager_tools_missing_from_server,[]);
 assert.equal(report.host_registry,'not_tested');
});

test('duplicate names and incompatible protocol fail closed',()=>{
 const report=inspectMcpContract({config,initialize:{result:{protocolVersion:'2026-07-28'}},listedTools:[...tools,tools[0]]});
 assert.equal(report.status,'failed');
 assert.ok(report.errors.includes('mcp_initialize_failed'));
 assert.ok(report.errors.includes('duplicate_tool_names'));
});

test('unexpected configured tools are disclosed without leaking local paths',()=>{
 const altered={mcpServers:{pilah:{command:'node',args:['/private/home/plugin/src/mcp.mjs'],tools:{secret_tool:{eager:true}}}}};
 const report=inspectMcpContract({config:altered,initialize,listedTools:tools});
 assert.ok(report.errors.includes('plugin_mcp_config_invalid'));
 assert.ok(report.unrecognized_configured_tools.includes('secret_tool'));
 assert.equal(JSON.stringify(report).includes('/private/home'),false);
});

test('real source checkout completes modern and legacy standard/minimal stdio probes',()=>{
 const standard=runMcpCheck({env:{...process.env,PILAH_MCP_SCHEMA_PROFILE:'standard'}});
 const minimal=runMcpCheck({env:{...process.env,PILAH_MCP_SCHEMA_PROFILE:'minimal'}});
 assert.equal(standard.status,'passed',JSON.stringify(standard));
 assert.equal(minimal.status,'passed',JSON.stringify(minimal));
 assert.equal(standard.scope,'local_stdio_contract_only');
 assert.equal(standard.server_info.name,'pilah');
 assert.equal(standard.advertised_tools.length,4);
 assert.equal(standard.protocol_matrix_total,6);
 assert.equal(standard.protocol_matrix_passed,6);
 assert.equal(standard.protocol.requested,MODERN_PROTOCOL);
 assert.ok(standard.protocol_matrix.some(x=>x.protocol===MODERN_PROTOCOL&&x.era==='modern'&&x.status==='passed'));
 assert.equal(standard.schema_profile,'standard');
 assert.equal(minimal.schema_profile,'minimal');
 assert.ok(minimal.schema_bytes.total<standard.schema_bytes.total);
});

test('modern MCP discovery requires resultType, identity, capabilities and cache hints',()=>{
 const discover={result:{resultType:'complete',supportedVersions:[MODERN_PROTOCOL,'2025-11-25'],
  capabilities:{tools:{},resources:{},prompts:{}},_meta:{'io.modelcontextprotocol/serverInfo':{name:'pilah',version:'1.3.0'}},
  ttlMs:60000,cacheScope:'public'}};
 const listed={resultType:'complete',tools,ttlMs:300000,cacheScope:'public'};
 const report=inspectModernMcpContract({config,discover,listedTools:listed});
 assert.equal(report.status,'passed');
 assert.equal(report.protocol_era,'modern');
 const incomplete=inspectModernMcpContract({config,discover:{result:{...discover.result,resultType:undefined}},listedTools:tools});
 assert.equal(incomplete.status,'failed');
 assert.ok(incomplete.errors.includes('mcp_discovery_failed'));
 assert.ok(incomplete.errors.includes('modern_result_type_missing'));
});

test('eager tool overrides are rejected and unknown configured tools fail local preflight',()=>{
 const eager={mcpServers:{pilah:{command:'node',args:['${PLUGIN_ROOT}/src/mcp.mjs'],env:{PILAH_MCP_SCHEMA_PROFILE:'minimal'},tools:{pilah_context:{eager:true}}}}};
 const result=inspectMcpContract({config:eager,initialize,listedTools:tools});
 assert.ok(result.errors.includes('unexpected_eager_tools'));
 const unknown={mcpServers:{pilah:{command:'node',args:['${PLUGIN_ROOT}/src/mcp.mjs'],env:{PILAH_MCP_SCHEMA_PROFILE:'minimal'},tools:{not_a_tool:{eager:true}}}}};
 const other=inspectMcpContract({config:unknown,initialize,listedTools:tools});
 assert.ok(other.errors.includes('unrecognized_configured_tools'));
});

test('local MCP process probes modern and legacy eras in isolated data directories',()=>{
 const seen=[];
 const report=runMcpCheck({exec:(_command,_args,options)=>{
  const isolated=options.env.PILAH_DATA_DIR;
  assert.ok(isolated);
  assert.notEqual(isolated,options.env.HOME);
  assert.equal(options.env.HOME,options.env.USERPROFILE);
  assert.equal(options.env.PILAH_DATA_DIR,isolated);
  assert.ok(options.env.APPDATA.startsWith(options.env.HOME));
  assert.ok(fs.existsSync(path.dirname(isolated)));
  const requests=options.input.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  seen.push(requests.map(x=>x.method));
  let messages;
  if(requests[0].method==='server/discover'){
   assert.deepEqual(requests.map(x=>x.method),['server/discover','tools/list']);
   const meta=requests[0].params._meta;
   assert.equal(meta['io.modelcontextprotocol/protocolVersion'],MODERN_PROTOCOL);
   messages=[
    {jsonrpc:'2.0',id:1,result:{resultType:'complete',supportedVersions:[MODERN_PROTOCOL,'2024-10-07','2024-11-05','2025-03-26','2025-06-18','2025-11-25'],capabilities:{tools:{},resources:{}},_meta:{'io.modelcontextprotocol/serverInfo':{name:'pilah',version:'1.3.0'}},ttlMs:3600000,cacheScope:'public'}},
    {jsonrpc:'2.0',id:2,result:{resultType:'complete',tools,ttlMs:300000,cacheScope:'public'}}
   ];
  }else{
   assert.deepEqual(requests.map(x=>x.method),['initialize','notifications/initialized','tools/list']);
   assert.equal(requests[1].id,undefined);
   const requestedProtocol=requests.find(x=>x.id===1)?.params?.protocolVersion;
   messages=[
    {jsonrpc:'2.0',id:1,result:{...initialize.result,protocolVersion:requestedProtocol}},
    {jsonrpc:'2.0',id:2,result:{tools}}
   ];
  }
  return {status:0,stdout:messages.map(x=>JSON.stringify(x)).join('\n')+'\n',stderr:''};
 }});
 assert.equal(report.status,'passed',JSON.stringify(report));
 assert.equal(seen.length,6);
 assert.deepEqual(seen[0],['server/discover','tools/list']);
 assert.equal(report.protocol_matrix_total,6);
});
