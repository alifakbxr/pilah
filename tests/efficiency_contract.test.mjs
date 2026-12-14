import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {TOOLS,validateArgs,getListedTools} from '../src/tools.mjs';
import {getPilahMode,authorizeWorkspace} from '../src/security.mjs';
import {Engine} from '../src/engine.mjs';
import {handleHookEvent} from '../scripts/hook.mjs';

test('MCP verify_handoff is available in the published contract',()=>{
  const tool=TOOLS.find(t=>t.name==='pilah_verify');
  assert.ok(tool);
  assert.ok(tool.inputSchema.properties.operation.enum.includes('verify_handoff'));
  assert.ok(tool.inputSchema.properties.worker_name);
  assert.ok(tool.inputSchema.properties.artifact);
  assert.ok(tool.inputSchema.properties.allow_stale);
  assert.ok(TOOLS.find(t=>t.name==='pilah_impact').inputSchema.properties.summary);
  assert.doesNotThrow(()=>validateArgs('pilah_verify',{
    workspace:process.cwd(),operation:'verify_handoff',
    worker_name:'worker-1',artifact:'report.xml',
    criteria:[{id:'required',test_name:'feature works'}]
  }));
  assert.throws(()=>validateArgs('pilah_verify',{
    workspace:process.cwd(),operation:'verify_handoff',unknown:true
  }),/Unknown argument/);
  assert.doesNotThrow(()=>validateArgs('pilah_impact',{workspace:process.cwd(),changed:['src/test.js'],summary:true}));
  assert.throws(()=>validateArgs('pilah_impact',{workspace:process.cwd(),summary:'yes'}),/Invalid boolean/);
});

test('compact Antigravity schema reduces eager context metadata without weakening runtime validation',()=>{
  const standard=getListedTools({schemaProfile:'standard'});
  const compact=getListedTools({schemaProfile:'minimal'});
  const full=standard.find(tool=>tool.name==='pilah_context');
  const small=compact.find(tool=>tool.name==='pilah_context');
  assert.ok(full&&small);
  assert.ok(Buffer.byteLength(JSON.stringify(small.inputSchema))<Buffer.byteLength(JSON.stringify(full.inputSchema)));
  assert.deepEqual(Object.keys(small.inputSchema.properties).sort(),Object.keys(full.inputSchema.properties).sort());
  assert.deepEqual(small.inputSchema.required,full.inputSchema.required);
  for(const action of full.inputSchema.properties.action.enum)assert.ok(small.inputSchema.properties.action.enum.includes(action));
  assert.doesNotThrow(()=>validateArgs('pilah_context',{workspace:process.cwd(),action:'orchestration',task:{
    tier:'pro',available_commands:['/teamwork'],workstreams:['frontend','backend'],
    dependencies:'low',milestones:3,long_horizon:true,file_ownership:'independent'
  }}));
  assert.throws(()=>validateArgs('pilah_context',{workspace:process.cwd(),action:'orchestration',task:{unknown:true}}),/Unknown argument/);
  assert.throws(()=>validateArgs('pilah_context',{workspace:process.cwd(),action:'orchestration',task:{workstreams:Array(31).fill('x')}}),/Invalid array/);
});

test('plugin MCP config pins compact schema profile and local checker reads configured environment',()=>{
  const config=JSON.parse(fs.readFileSync(new URL('../mcp_config.json',import.meta.url),'utf8'));
  assert.equal(config.mcpServers.pilah.env.PILAH_MCP_SCHEMA_PROFILE,'minimal');
});

test('file URL conversion preserves OS-native paths including encoded spaces',()=>{
  const dir=path.join(os.tmpdir(),'pilah filename with spaces','unicode-é');
  const url=pathToFileURL(dir).href;
  assert.equal(fileURLToPath(url),dir);
});

test('fresh installations default to always-on while preserving explicit legacy on-demand settings',()=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-opt-in-'));
  const keys=['HOME','USERPROFILE','PILAH_DATA_DIR','PLUGIN_DATA','PILAH_MODE'];
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try{
    process.env.HOME=base;
    process.env.USERPROFILE=base;
    process.env.PILAH_DATA_DIR=path.join(base,'data');
    delete process.env.PLUGIN_DATA;
    delete process.env.PILAH_MODE;
    assert.equal(getPilahMode(),'always-on');
    const args={hookEventName:'SessionStart',conversationId:'test-session-1234',workspacePaths:[],cwd:base};
    assert.ok(Array.isArray(handleHookEvent(args,{baseDir:path.join(base,'data')}).injectSteps));
    const settings=path.join(base,'.config','pilah','settings.json');
    fs.mkdirSync(path.dirname(settings),{recursive:true});
    fs.writeFileSync(settings,JSON.stringify({mode:'on-demand'}));
    assert.equal(getPilahMode(),'on-demand');
    assert.deepEqual(handleHookEvent(args,{baseDir:path.join(base,'data')}),{});
    fs.writeFileSync(settings,'{corrupted-json');
    assert.equal(getPilahMode(),'always-on');
    fs.writeFileSync(settings,JSON.stringify({mode:'invalid'}));
    assert.equal(getPilahMode(),'always-on');
    process.env.PILAH_MODE='on-demand';
    assert.equal(getPilahMode(),'on-demand');
  }finally{
    for(const [k,v] of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v;
    fs.rmSync(base,{recursive:true,force:true});
  }
});

test('Always-On bounded impact summary preserves risk, uncertainty and full counts',()=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-impact-summary-'));
  const keys=['HOME','USERPROFILE','PILAH_DATA_DIR' ,'PLUGIN_DATA'];
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  let engine;
  try{
    process.env.HOME=path.join(base,'home');
    process.env.USERPROFILE=process.env.HOME;
    process.env.PILAH_DATA_DIR=path.join(base,'data');
    delete process.env.PLUGIN_DATA;
    delete process.env.PLUGIN_DATA;
    fs.mkdirSync(process.env.HOME);
    const root=path.join(base,'work');
    fs.mkdirSync(path.join(root,'src'),{recursive:true});
    fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({name:'test-project'}));
    fs.writeFileSync(path.join(root,'src','auth.js'),'export const auth = true;');
    for(let i=0;i<15;i++){
      fs.writeFileSync(path.join(root,'src',`page${i}.js`),`import {auth} from './auth.js'; export const value=${i};`);
    }
    authorizeWorkspace(root);
    engine=new Engine();
    const full=engine.impact({workspace:root,changed:['src/auth.js']});
    const quick=engine.impact({workspace:root,changed:['src/auth.js'],summary:true});
    assert.equal(quick.summary,true);
    assert.equal(quick.risk,full.risk);
    assert.equal(quick.coverage.static_only,true);
    assert.equal(quick.coverage.output_bounded,true);
    assert.deepEqual(quick.uncertainty,full.uncertainty);
    assert.equal(quick.affected_total,full.affected_total);
    assert.ok(quick.affected_total>=full.affected.length);
    assert.ok(quick.affected.length<=8);
    assert.ok(quick.affected.length<=full.affected.length);
    assert.ok(quick.related_tests.length<=5);
    assert.ok(JSON.stringify(quick).length<JSON.stringify(full).length);
    assert.equal(quick.tokens_affected,undefined);
    assert.ok(full.teamwork_advisory, 'Broad dependency changes may justify Teamwork advisory');
    assert.equal(full.teamwork_advisory.capability_confirmed,false);
    assert.equal(full.teamwork_advisory.user_approval_required,true);
    assert.equal(full.teamwork_advisory.automatic_worker_launch,false);
    // Sensitive risk alone is not evidence that parallel execution is beneficial.
    const solo=path.join(root,'src','payments.js');
    fs.writeFileSync(solo,'export const payment = true;');
    const highRisk=engine.impact({workspace:root,changed:['src/payments.js']});
    assert.equal(highRisk.risk,'high');
    assert.equal(highRisk.teamwork_advisory,undefined);
  }finally{
    try{engine?.close()}catch{}
    for(const [k,v] of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v;
    fs.rmSync(base,{recursive:true,force:true});
  }
});

test('permanent plugin rule stays tiny and PreInvocation hook remains bounded',()=>{
  const rule=fs.readFileSync(new URL('../rules/AGENTS.md',import.meta.url),'utf8');
  const hooks=JSON.parse(fs.readFileSync(new URL('../hooks.json',import.meta.url),'utf8'));
  assert.ok(rule.length<400,'Persistent rule must not carry full always-on policy on each turn');
  for(const group of Object.values(hooks)) if(group.PreInvocation) {
    assert.equal(group.PreInvocation.length,1);
    assert.deepEqual(group.PreInvocation.map(x=>x.command),['node ./scripts/pre-invocation-hook.mjs']);
    for(const hook of group.PreInvocation){assert.equal(hook.timeout,8);assert.equal(hook.type,'command')
    assert.equal(group.enabled,true)}
  }
  assert.ok(Object.values(hooks).some(group=>Array.isArray(group.PreInvocation)));
});
