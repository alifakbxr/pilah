import test from 'node:test';
import assert from 'node:assert/strict';
import {isPilahInvocation,buildInterventionLedger} from '../scripts/intervention-ledger.mjs';
const p=(i)=>({type:'PLANNER_RESPONSE',step_index:i,created_at:'2026-11-17T09:00:00Z',tool_calls:[{name:'call_mcp_tool',args:{ServerName:'"pilah_pilah"',ToolName:'"pilah_impact"',Arguments:'{"workspace":"/private/data"}'}}]});
test('classifies invalid, denied and successful interventions without leaking text',()=>{
 const events=[p(1),{type:'GENERIC',step_index:2,status:'ERROR',content:'Unknown argument: files /secret'},p(3),{type:'GENERIC',step_index:4,status:'ERROR',content:'Workspace is not authorized /secret'},p(5),{type:'GENERIC',step_index:6,status:'DONE',content:'{"risk":"high","workspace":"/secret"}'}];
 const r=buildInterventionLedger(events);
 assert.equal(r.total_invocations,3);
 assert.equal(r.counts['invalid-arguments'],1);assert.equal(r.counts['authorization-denied'],1);assert.equal(r.counts.succeeded,1);
 assert.equal(JSON.stringify(r).includes('/secret'),false);
 assert.equal(r.interventions[2].attributed_model_tokens,null);
});
test('no result is unknown rather than success',()=>assert.equal(buildInterventionLedger([p(1)]).counts['no-result'],1));
test('generic non-PILAH tool does not count',()=>assert.equal(isPilahInvocation({name:'run_command'}),null));
test('PILAH MCP eager and namespaced calls resolve exact tools despite overlapping server prefixes',()=>{
 for(const [name,expected] of [
  ['mcp_pilah_pilah_context','pilah_context'],
  ['mcp_pilah_pilah_pilah_context','pilah_context'],
  ['mcp__pilah__pilah_context','pilah_context'],
  ['mcp__pilah_pilah__pilah_impact','pilah_impact'],
  ['pilah/pilah_context','pilah_context'],
  ['pilah_pilah/pilah_evidence','pilah_evidence'],
  ['mcp_pilah_pilah_verify','pilah_verify']
 ])assert.equal(isPilahInvocation({name}),expected,name);
 assert.equal(isPilahInvocation({name:'mcp_unrelated_pilah_context'}),null);
 assert.equal(isPilahInvocation({name:'pilah_context',args:{ServerName:'unrelated'}}),null);
});

test('bare tool name with explicit foreign server is not attributed to PILAH',()=>{
 assert.equal(isPilahInvocation({name:'pilah_context',args:{ServerName:'foreign'}}),null);
 assert.equal(isPilahInvocation({name:'pilah_context',args:{ServerName:'"pilah_pilah"'}}),'pilah_context');
 assert.equal(isPilahInvocation({name:'pilah_context'}),'pilah_context');
 assert.equal(isPilahInvocation({name:'a2a_context'}),null);
 assert.equal(isPilahInvocation({name:'mcp__a2a_a2a__a2a_context'}),null);
});




test('replayed planner events count once and unknown tool names never leak',()=>{
 const replay={type:'PLANNER_RESPONSE',step_index:1,tool_calls:[{name:'call_mcp_tool',args:{ServerName:'pilah_pilah',ToolName:'a2a_token-containing-secret'}}]};
 const output=buildInterventionLedger([replay,{...replay},{type:'GENERIC',step_index:2,status:'DONE',content:'success'}]);
 assert.equal(output.total_invocations,1);
 assert.equal(output.interventions[0].tool,'unknown-pilah-tool');
 assert.equal(JSON.stringify(output).includes('secret'),false);
});

test('a later planner turn cannot steal a different invocation result',()=>{
 const r=buildInterventionLedger([p(1),p(2),{type:'GENERIC',step_index:3,status:'DONE',content:'ok'}]);
 assert.equal(r.interventions[0].outcome,'no-result');
 assert.equal(r.interventions[1].outcome,'succeeded');
});
test('long transcript uses bounded next-event lookups',()=>{
 const records=[];
 for(let i=0;i<1500;i++){records.push(p(i*2+1),{type:'GENERIC',step_index:i*2+2,status:'DONE',content:'ok'});}
 const r=buildInterventionLedger(records);
 assert.equal(r.total_invocations,1500);
 assert.equal(r.counts.succeeded,1500);
});

test('namespaced Antigravity PILAH MCP invocations are recognized without logging arguments',()=>{
 for(const name of ['pilah_pilah/pilah_context','pilah/pilah_impact','mcp__pilah_pilah__pilah_verify']){
   assert.ok(['pilah_context','pilah_impact','pilah_verify'].includes(isPilahInvocation({name})),name);
 }
 assert.equal(isPilahInvocation({name:'other_mcp/pilah_context'}),null);
 const result=buildInterventionLedger([
   {type:'PLANNER_RESPONSE',step_index:1,tool_calls:[{name:'pilah_pilah/pilah_context',args:{workspace:'/private/secret'}}]},
   {type:'GENERIC',step_index:2,status:'DONE',content:'{"status":"error","code":"workspace_authorization_required","message":"Private path /private/secret"}'},
   {type:'PLANNER_RESPONSE',step_index:3,tool_calls:[{name:'mcp__pilah_pilah__pilah_impact'}]},
   {type:'GENERIC',step_index:4,status:'DONE',content:'{"isError":true,"content":[{"type":"text","text":"{\\\"status\\\":\\\"error\\\",\\\"code\\\":\\\"invalid_tool_arguments\\\"}"}]}'}
 ]);
 assert.equal(result.total_invocations,2);
 assert.equal(result.counts['authorization-denied'],1);
 assert.equal(result.counts['invalid-arguments'],1);
 assert.equal(JSON.stringify(result).includes('/private/secret'),false);
});

test('official Antigravity eager function naming is counted; foreign MCP is never attributed',()=>{
 for(const name of ['mcp_pilah_pilah_pilah_context','mcp_pilah_pilah_pilah_impact','mcp_pilah_pilah_verify']){
  assert.ok(isPilahInvocation({name}),name);
 }
 assert.equal(isPilahInvocation({name:'mcp_unrelated_pilah_context'}),null);
 assert.equal(isPilahInvocation({name:'call_mcp_tool',args:{ServerName:'foreign',ToolName:'pilah_context'}}),null);
 const r=buildInterventionLedger([
  {type:'PLANNER_RESPONSE',step_index:1,tool_calls:[{name:'mcp_pilah_pilah_pilah_context'}]},
  {type:'GENERIC',step_index:2,status:'DONE',content:'{}'},
  {type:'PLANNER_RESPONSE',step_index:3,tool_calls:[{name:'call_mcp_tool',args:{ServerName:'other',ToolName:'pilah_context'}}]}
 ]);
 assert.equal(r.total_invocations,1);
 assert.equal(r.counts.succeeded,1);
});
