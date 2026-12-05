import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {isPilahMcpCall} from '../src/mcp-invocation.mjs';
import {analyzeAgentTrace,classifyTool} from '../scripts/compare-agent-traces.mjs';
import {ALWAYS_ON_POLICY} from '../scripts/hook.mjs';
import {getMcpAppHtml} from '../src/mcp-app.mjs';

const known=[
 {name:'pilah_context'},
 {name:'mcp_pilah_pilah_pilah_context'},
 {name:'mcp_pilah_pilah_pilah_impact'},
 {name:'mcp__pilah_pilah__pilah_verify'},
 {name:'pilah_pilah/pilah_evidence'},
 {name:'call_mcp_tool',args:{ServerName:'pilah_pilah',ToolName:'pilah_impact',Arguments:{workspace:'/not-shared'}}},
 {name:'call_mcp_tool',args:{ServerName:'"pilah_pilah"',ToolName:'"pilah_context"'}},
 {name:'mcp_a2a_a2a_a2a_context'},
 {name:'mcp__verifykit_verifykit__verifykit_evidence'}
];
test('strict classifier recognizes only PILAH direct, eager and lazy invocations',()=>{
 for(const c of known.slice(0,7)){
   assert.equal(isPilahMcpCall(c),true,c.name);
   assert.equal(classifyTool(c),'mcp',c.name);
 }
 for(const c of known.slice(7)){
   assert.equal(isPilahMcpCall(c),false,c.name);
   assert.equal(classifyTool(c),'mcp',c.name);
 }
});
test('ordinary file reads, shell mentions and foreign MCP tools never count as PILAH',()=>{
 for(const c of [
   {name:'read_file',args:{path:'skills/pilah/SKILL.md'}},
   {name:'run_command',args:{CommandLine:'node scripts/pilah.mjs doctor'}},
   {name:'call_mcp_tool',args:{ServerName:'foreign',ToolName:'pilah_context'}},
   {name:'call_mcp_tool',args:{ServerName:'pilah_pilah',ToolName:'not_a_pilah_tool'}},
   {name:'pilah_context',args:{ServerName:'foreign'}},
   {name:'mcp_foreign_pilah_context'},
   {name:'mcp_pilah_pilah_not_a_pilah_tool'},
   {name:'pilah_context_hidden'},
   {name:'call_mcp_tool',args:{ToolName:'pilah_context'}},
   {name:'read_file',args:{Path:'mcp_pilah_pilah_pilah_context'}}
 ])assert.equal(isPilahMcpCall(c),false,c.name);
});
test('trace report distinguishes observed calls from tool availability and never leaks arguments',()=>{
 const trace=[
  {type:'USER_INPUT',step_index:0,content:'private password and /pilah'},
  {type:'PLANNER_RESPONSE',step_index:1,tool_calls:[
   {name:'read_file',args:{path:'skills/pilah/SKILL.md',secret:'abcSECRET'}},
   {name:'run_command',args:{CommandLine:'node scripts/pilah.mjs doctor'}},
   {name:'call_mcp_tool',args:{ServerName:'other',ToolName:'pilah_context'}}
  ]},
  {type:'PLANNER_RESPONSE',step_index:2,tool_calls:[
   {name:'mcp_pilah_pilah_pilah_context',args:{workspace:'/private/secret',query:'private-secret'}},
   {name:'call_mcp_tool',args:{ServerName:'pilah_pilah',ToolName:'pilah_verify',Arguments:{api_key:'SECRET'}}}
  ]}
 ];
 const r=analyzeAgentTrace(trace);
 assert.equal(r.tool_calls,5);
 assert.equal(r.tool_categories.mcp,3);
 assert.equal(r.pilah_mcp_calls,2);
 assert.equal(r.other_mcp_calls,1);
 assert.equal(r.pilah_mcp_availability,'not_observable_from_call_log');
 for(const secret of ['abcSECRET','/private/secret','private-secret','api_key','password'])
  assert.ok(!JSON.stringify(r).includes(secret),secret);
 const noCalls=analyzeAgentTrace(trace.slice(0,2));
 assert.equal(noCalls.pilah_mcp_calls,0);
 assert.equal(noCalls.pilah_mcp_availability,'not_observable_from_call_log');
});
test('skill and opt-in hook document real host MCP namespace without forcing use',()=>{
 const skill=fs.readFileSync(new URL('../skills/pilah/SKILL.md',import.meta.url),'utf8');
 assert.match(skill,/all four tools are lazy-loaded/i);
 assert.match(skill,/call_mcp_tool/);
 assert.match(skill,/discover exact server and tool names/);
 assert.match(skill,/Antigravity owns reasoning/);
 assert.match(ALWAYS_ON_POLICY,/call_mcp_tool/);
 assert.match(ALWAYS_ON_POLICY,/All tools are lazy/);
 assert.match(ALWAYS_ON_POLICY,/No chains without new evidence/);
});

test('MCP App dashboard separates observed session data from unverified host state',()=>{
 const html=getMcpAppHtml({session:{status:'not_observed'},mode:'on-demand',graph:{nodes:[],edges:[]}});
 assert.ok(html.includes('No hook heartbeat'));
 assert.ok(html.includes('Hook observed'));
 assert.ok(html.includes('on-demand mode'));
 assert.ok(html.includes('No usage evidence in this snapshot'));
 assert.ok(html.includes('Token columns are local payload estimates'));
 assert.ok(html.includes('cannot independently verify whether the host has disabled or unloaded the plugin'));
 assert.ok(html.includes('Memory Graph'));
 assert.ok(html.includes('Task memory graph'));
 assert.ok(!html.includes('Enabled (70% cut)'));
 assert.ok(!html.includes('Native-First Active'));
 assert.ok(!html.includes('window.addEventListener(\'message\''));
 const script=html.split('<script>')[1]?.split('</script>')[0];
 assert.ok(script,'Dashboard script must be present');
 assert.doesNotThrow(()=>new vm.Script(script),'Dashboard client script must parse before host rendering');
});
