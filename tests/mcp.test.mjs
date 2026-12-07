import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Database} from '../src/sqlite-compat.mjs';
import {Store} from '../src/storage.mjs';

const pkgVersion=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;

function spawnServer(extraEnv={}){const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-mcp-'));
  const p=spawn(process.execPath,['src/mcp.mjs'],{cwd:path.resolve('.'),env:{...process.env,HOME:temp,USERPROFILE:temp,PILAH_DATA_DIR:path.join(temp,'db'),...extraEnv},stdio:['pipe','pipe','pipe']});
  const lines=createInterface({input:p.stdout});const pending=[];lines.on('line',line=>{const fn=pending.shift();if(fn)fn(JSON.parse(line))});
  const ask=(req)=>new Promise((resolve,reject)=>{pending.push(resolve);p.stdin.write(JSON.stringify(req)+'\n',err=>{if(err)reject(err)})});
  const close=async ()=>{
    try{p.stdin.end()}catch{}
    try{p.kill()}catch{}
    await new Promise(resolve=>{
      if(p.exitCode!==null) return resolve();
      p.on('close',resolve);
      setTimeout(resolve,500);
    });
    try{fs.rmSync(temp,{recursive:true,force:true})}catch{}
  };
  return {p,temp,ask,close};
}
test('MCP handshake, default 4-tool listing, legacy alias routing, resources, and safe permission rejection',async()=>{
  const {temp,ask,close}=spawnServer();try{
    const init=await ask({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'0.1'}}});
    assert.equal(init.result.serverInfo.name,'pilah');
    assert.equal(init.result.protocolVersion,'2025-03-26');
    assert.ok(init.result.capabilities.resources);
    const newer=await ask({jsonrpc:'2.0',id:20,method:'initialize',params:{protocolVersion:'2026-07-28'}});
    assert.equal(newer.error.code,-32602);
    assert.deepEqual(newer.error.data.supported,['2024-10-07','2024-11-05','2025-03-26','2025-06-18','2025-11-25']);
    assert.ok(!newer.result);
    const unsupported=await ask({jsonrpc:'2.0',id:21,method:'initialize',params:{protocolVersion:'2099-01-01'}});
    assert.equal(unsupported.error.code,-32602);

    const tools=await ask({jsonrpc:'2.0',id:2,method:'tools/list',params:{}});
    assert.equal(tools.result.tools.length,4);
    assert.ok(tools.result.tools.every(t=>t.name.startsWith('pilah_')));
    const ctxTool=tools.result.tools.find(t=>t.name==='pilah_context');
    assert.equal(ctxTool?._meta?.ui?.resourceUri,'ui://pilah/app.html');
    assert.deepEqual(ctxTool?._meta?.['com.google.antigravity/ui']?.entrypoints?.map(x=>x.type),['global','aux_pane']);

    for(const retiredName of ['a2a_context','verifykit_context']){
      const retired=await ask({jsonrpc:'2.0',id:'retired-'+retiredName,method:'tools/call',params:{name:retiredName,arguments:{workspace:'/tmp'}}});
      assert.equal(retired.result.isError,true);
      assert.match(retired.result.content[0].text,/unknown_tool/);
    }

    // Authorize a workspace in temp allowlist and test skeleton + resources
    const work=path.join(temp,'proj');
    fs.mkdirSync(path.join(work,'src'),{recursive:true});
    fs.writeFileSync(path.join(work,'package.json'),'{"name":"proj"}');
    fs.writeFileSync(path.join(work,'src','app.js'),'// comment\nexport const x = "https://a.com//b";\n');
    const cfgDir=path.join(temp,'.config','pilah');
    fs.mkdirSync(cfgDir,{recursive:true});
    fs.writeFileSync(path.join(cfgDir,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(work)]}));

    const skel=await ask({jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'pilah_context',arguments:{workspace:work,action:'skeleton',file:'src/app.js'}}});
    assert.equal(skel.result.isError,false);
    const skelJson=JSON.parse(skel.result.content[0].text);
    assert.ok(!skelJson.files[0].skeleton.includes('// comment'));
    assert.ok(skelJson.files[0].skeleton.includes('https://a.com//b'));

    const dataDir=path.join(temp,'db');
    fs.mkdirSync(dataDir,{recursive:true});
    fs.writeFileSync(path.join(dataDir,'active-session.json'),JSON.stringify({
      latest:{conversationId:'dashboard-session',workspacePaths:[work],cwd:work,updatedAt:new Date().toISOString()},
      byWorkspace:{
        [work]:{conversationId:'dashboard-session',updatedAt:new Date().toISOString()},
        [path.join(temp,'other-proj')]:{conversationId:'older-conversation',updatedAt:new Date(Date.now()-60000).toISOString()}
      }
    }));
    const resList=await ask({jsonrpc:'2.0',id:5,method:'resources/list',params:{}});
    assert.ok(resList.result.resources.length>=4);
    assert.ok(resList.result.resources.some(r=>r.uri==='ui://pilah/app.html'));

    const appRead=await ask({jsonrpc:'2.0',id:51,method:'resources/read',params:{uri:'ui://pilah/app.html'}});
    assert.equal(appRead.result.contents[0].mimeType,'text/html;profile=mcp-app');
    assert.ok(appRead.result.contents[0].text.includes('PILAH Dashboard'));
    assert.ok(appRead.result.contents[0].text.includes('Memory Graph'));
    assert.ok(appRead.result.contents[0].text.includes('Capability inventory'));
    assert.ok(appRead.result.contents[0].text.includes('Task memory graph'));
    assert.ok(appRead.result.contents[0].text.includes('src/app.js'),'Dashboard should include authorized workspace graph data');
    assert.ok(appRead.result.contents[0].text.includes('"status":"observed"'),'Latest session remains observable when other workspaces retain different conversations');
    assert.ok(!appRead.result.contents[0].text.includes(temp),'Dashboard must not disclose absolute workspace or home paths');
    assert.ok(!appRead.result.contents[0].text.includes('Illustrative Dependency Flow'));
    const resRead=await ask({jsonrpc:'2.0',id:6,method:'resources/read',params:{uri:'pilah://status'}});
    const statusObj=JSON.parse(resRead.result.contents[0].text);
    assert.equal(statusObj.name,'pilah');
    assert.equal(typeof statusObj.authorized_workspace_count,'number');
    assert.equal(typeof statusObj.antigravity_workspace_count,'number');
    assert.equal(typeof statusObj.data_dir_configured,'boolean');
    assert.equal(typeof statusObj.active_workspace_authorized,'boolean');
    assert.equal(statusObj.data_dir,undefined);
    assert.equal(statusObj.authorized_workspaces,undefined);
    assert.equal(statusObj.antigravity_workspaces,undefined);
    assert.ok(!JSON.stringify(statusObj).includes(temp),'Status must never disclose HOME, data directories, or authorized workspace paths');

    // resources/read previously passed raw authorization errors through JSON-RPC.
    const notTrusted=path.join(temp,'untrusted');
    fs.mkdirSync(notTrusted);
    fs.writeFileSync(path.join(notTrusted,'package.json'),JSON.stringify({name:'untrusted'}));
    fs.writeFileSync(path.join(temp,'db','active-session.json'),JSON.stringify({
      latest:{conversationId:'untrusted-session',workspacePaths:[notTrusted]},
      byWorkspace:{[notTrusted]:{conversationId:'untrusted-session'}}
    }));
    const deniedResource=await ask({jsonrpc:'2.0',id:16,method:'resources/read',params:{uri:'pilah://side-questions'}});
    assert.equal(deniedResource.error.code,-32000);
    assert.ok(!JSON.stringify(deniedResource).includes(temp),'Denied resources must not echo the host path');

    const resUnknown=await ask({jsonrpc:'2.0',id:7,method:'resources/read',params:{uri:'pilah://missing'}});
    assert.equal(resUnknown.error.code,-32002);
    for(const uri of ['a2a://status','a2a://side-questions','a2a://workspace/summary']){
      const retired=await ask({jsonrpc:'2.0',id:'retired-'+uri,method:'resources/read',params:{uri}});
      assert.equal(retired.error.code,-32002,uri);
    }

    const unknown=await ask({jsonrpc:'2.0',id:8,method:'method/unknown',params:{}});
    assert.equal(unknown.error.code,-32601);
  }finally{await close()}
});

test('dashboard loads authorized indexed database history when no active-session heartbeat exists',async()=>{
  const {temp,ask,close}=spawnServer();try{
    const work=path.join(temp,'persisted-project');
    fs.mkdirSync(path.join(work,'src'),{recursive:true});
    fs.writeFileSync(path.join(work,'package.json'),'{"name":"persisted-project"}');
    fs.writeFileSync(path.join(work,'src','saved.js'),'export const persisted = true;');
    const cfgDir=path.join(temp,'.config','pilah');
    fs.mkdirSync(cfgDir,{recursive:true});
    fs.writeFileSync(path.join(cfgDir,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(work)],revoked:[]}));

    const indexed=await ask({jsonrpc:'2.0',id:1,method:'tools/call',params:{
      name:'pilah_context',arguments:{workspace:work,action:'inspect'}
    }});
    assert.equal(indexed.result.isError,false);
    assert.equal(fs.existsSync(path.join(temp,'db','active-session.json')),false,
      'fixture intentionally has no hook heartbeat');

    const app=await ask({jsonrpc:'2.0',id:2,method:'resources/read',params:{uri:'ui://pilah/app.html'}});
    const html=app.result.contents[0].text;
    assert.ok(html.includes('saved.js'),'Dashboard should query the persisted workspace index');
    assert.ok(html.includes('"source":"database_history"'));
    assert.ok(html.includes('"schema_version":3'),'Dashboard must expose the migrated schema version');
    assert.ok(html.includes('"sqlite_user_version":3'),'SQLite user_version must match the canonical schema');
    assert.ok(html.includes('"status":"not_observed"'),
      'Database history must not be misrepresented as a live hook session');
    assert.ok(!html.includes(temp),'Dashboard must not disclose absolute workspace or home paths');
  }finally{await close()}
});

test('retired alias environment variables cannot expand the public tool surface',async()=>{
  const {ask,close}=spawnServer({A2A_LEGACY_TOOL_ALIASES:'1'});try{
    const tools=await ask({jsonrpc:'2.0',id:1,method:'tools/list',params:{}});
    assert.equal(tools.result.tools.length,4);
    assert.ok(tools.result.tools.every(t=>t.name.startsWith('pilah_')));
  }finally{await close()}
});

test('hook.mjs fails open on malformed stdin and handles PostToolUse',()=>{
  const resBad=spawnSync(process.execPath,['scripts/hook.mjs'],{input:'{broken json',encoding:'utf8'});
  assert.equal(resBad.status,0);
  assert.equal(resBad.stdout.trim(),'{}');

  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-hook-'));
  try{
    const resPost=spawnSync(process.execPath,['scripts/hook.mjs'],{
      input:JSON.stringify({hookEventName:'PostToolUse',conversationId:'c1',toolCall:{name:'run_command',args:{CommandLine:'npm test'}}}),
      env:{...process.env,HOME:temp,PLUGIN_DATA:path.join(temp,'pdata')},
      encoding:'utf8'
    });
    assert.equal(resPost.status,0);
    assert.equal(resPost.stdout.trim(),'{}');
    // No trusted workspace -> never create a global native-run record.
    assert.equal(fs.existsSync(path.join(temp,'pdata','last-test-run.json')),false);
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
});

test('MCP stdio supports 2025-06-18 and 2025-11-25 core capabilities without claiming modern tasks',async()=>{
 for(const protocolVersion of ['2024-10-07','2024-11-05','2025-06-18','2025-11-25']){
  const {ask,close}=spawnServer();
  try{
   const init=await ask({jsonrpc:'2.0',id:'init-'+protocolVersion,method:'initialize',
      params:{protocolVersion,capabilities:{},clientInfo:{name:'fixture',version:'1'}}});
   assert.equal(init.result.protocolVersion,protocolVersion);
   assert.ok(init.result.capabilities.tools);
   assert.equal(init.result.capabilities.tasks,undefined);
   const listed=await ask({jsonrpc:'2.0',id:'list-'+protocolVersion,method:'tools/list'});
   assert.equal(listed.result.tools.length,4);
  }finally{await close()}
 }
});


test('stdio MCP impact cursor retrieves bounded pages, preserves source revision and denies stale reuse',async()=>{
 const {temp,ask,close}=spawnServer();
 try{
  const workspace=path.join(temp,'impact-workspace');
  const put=(name,body)=>{
   const file=path.join(workspace,name);
   fs.mkdirSync(path.dirname(file),{recursive:true});
   fs.writeFileSync(file,body);
  };
  put('package.json',JSON.stringify({name:'impact-stdio-fixture',type:'module'}));
  put('src/provider.js','export const shared=1;\n');
  put('src/else.js','export const elseValue=1;\n');
  for(let i=0;i<36;i++)put('src/consumer'+String(i).padStart(2,'0')+'.js',
   "import {shared} from './provider.js'; export const checked=shared;\n");
  for(let i=0;i<15;i++)put('tests/provider'+String(i).padStart(2,'0')+'.test.js',
   "import {shared} from '../src/provider.js'; export const ok=shared===1;\n");
  put('src/unrelated.js',"import {elseValue} from './else.js'; export const ignored=elseValue;\n");
  const allowlist=path.join(temp,'.config','pilah','allowed-workspaces.json');
  fs.mkdirSync(path.dirname(allowlist),{recursive:true});
  fs.writeFileSync(allowlist,JSON.stringify({version:1,allowed:[fs.realpathSync(workspace)],revoked:[]}));

  const listed=await ask({jsonrpc:'2.0',id:100,method:'tools/list'});
  const impactTool=listed.result.tools.find(t=>t.name==='pilah_impact');
  assert.ok(impactTool);
  assert.equal(impactTool.inputSchema.properties.cursor.type,'string');

  let id=101;
  const call=async args=>{
   const result=await ask({jsonrpc:'2.0',id:id++,method:'tools/call',
    params:{name:'pilah_impact',arguments:args}});
   assert.ok(result.result,'MCP call must have result envelope');
   return {envelope:result.result,data:JSON.parse(result.result.content[0].text)};
  };
  const inputs={workspace,changed:['src/provider.js'],depth:3,summary:false};
  const first=await call(inputs);
  assert.equal(first.envelope.isError,false);
  assert.equal(first.data.coverage.analysis_complete,false);
  assert.equal(first.data.coverage.result_truncated,true);
  assert.equal(first.data.affected.length,25);
  assert.ok(first.data.affected_total>=51);
  assert.ok(first.data.related_tests_total>=15);
  assert.ok(first.data.pagination.affected.next_cursor);
  assert.ok(first.data.pagination.related_tests.next_cursor);
  assert.equal(first.data.teamwork_advisory.affected_count,first.data.affected_total);

  const items=[...first.data.affected],related=[...first.data.related_tests];
  let cursor=first.data.pagination.affected.next_cursor;
  let pages=0;
  while(cursor!==null){
   assert.ok(++pages<=15,'bounded continuation loop');
   const result=await call({...inputs,cursor});
   assert.equal(result.envelope.isError,false);
   assert.equal(result.data.revision,first.data.revision);
   assert.equal(result.data.affected_total,first.data.affected_total);
   items.push(...result.data.affected);
   cursor=result.data.pagination.affected.next_cursor;
  }
  assert.equal(items.length,first.data.affected_total);
  assert.equal(new Set(items.map(i=>i.path)).size,items.length);
  assert.ok(!items.some(i=>i.path==='src/unrelated.js'||i.path==='src/else.js'));
  cursor=first.data.pagination.related_tests.next_cursor;pages=0;
  while(cursor!==null){
   assert.ok(++pages<=20,'bounded related-tests continuation');
   const result=await call({...inputs,cursor});
   assert.equal(result.envelope.isError,false);
   related.push(...result.data.related_tests);
   cursor=result.data.pagination.related_tests.next_cursor;
  }
  assert.equal(related.length,first.data.related_tests_total);
  assert.equal(new Set(related).size,related.length);
  assert.ok(related.some(p=>p==='tests/provider14.test.js'));

  const continuation=first.data.pagination.affected.next_cursor;
  const invalid=await call({...inputs,cursor:continuation,changed:['src/else.js']});
  assert.equal(invalid.envelope.isError,true);
  assert.equal(invalid.data.code,'invalid_tool_arguments');
  assert.ok(!JSON.stringify(invalid).includes(temp),'Invalid cursor must not leak workspace path');

  put('src/provider.js','export const shared=2;\n');
  const stale=await call({...inputs,cursor:continuation});
  assert.equal(stale.envelope.isError,true);
  assert.equal(stale.data.code,'source_freshness_unconfirmed');
  assert.ok(!JSON.stringify(stale).includes(temp),'Stale cursor must not leak workspace path');
 }finally{await close()}
});


test('MCP modern 2026-07-28 discovery and stateless requests coexist with legacy protocol support',async()=>{
 const {ask,close}=spawnServer();
 const meta=(protocolVersion='2026-07-28')=>({
  'io.modelcontextprotocol/protocolVersion':protocolVersion,
  'io.modelcontextprotocol/clientInfo':{name:'modern-fixture',version:'1.0.0'},
  'io.modelcontextprotocol/clientCapabilities':{}
 });
 try{
  const discover=await ask({jsonrpc:'2.0',id:'discover',method:'server/discover',params:{_meta:meta()}});
  assert.equal(discover.result.resultType,'complete');
  assert.ok(discover.result.supportedVersions.includes('2026-07-28'));
  assert.ok(discover.result.supportedVersions.includes('2025-11-25'));
  assert.deepEqual(discover.result.capabilities,{tools:{},resources:{},prompts:{}});
  assert.deepEqual(discover.result._meta['io.modelcontextprotocol/serverInfo'],{name:'pilah',version:pkgVersion});
  assert.equal(discover.result.cacheScope,'public');
  assert.equal(discover.result.ttlMs,3600000);

  const listed=await ask({jsonrpc:'2.0',id:'list',method:'tools/list',params:{_meta:meta()}});
  assert.equal(listed.result.resultType,'complete');
  assert.deepEqual(listed.result._meta['io.modelcontextprotocol/serverInfo'],{name:'pilah',version:pkgVersion});
  assert.equal(listed.result.tools.length,4);
  assert.equal(listed.result.ttlMs,300000);
  assert.equal(listed.result.cacheScope,'public');

  const resourceList=await ask({jsonrpc:'2.0',id:'resources',method:'resources/list',params:{_meta:meta()}});
  assert.equal(resourceList.result.resultType,'complete');
  assert.equal(resourceList.result.cacheScope,'public');
  assert.equal(resourceList.result.ttlMs,300000);
  const resourceRead=await ask({jsonrpc:'2.0',id:'resource-read',method:'resources/read',params:{uri:'pilah://status',_meta:meta()}});
  assert.equal(resourceRead.result.resultType,'complete');
  assert.equal(resourceRead.result.cacheScope,'private');
  assert.equal(resourceRead.result.ttlMs,0);
  const promptList=await ask({jsonrpc:'2.0',id:'prompts',method:'prompts/list',params:{_meta:meta()}});
  assert.equal(promptList.result.resultType,'complete');
  assert.equal(promptList.result.cacheScope,'public');
  assert.equal(promptList.result.ttlMs,300000);

  const denied=await ask({jsonrpc:'2.0',id:'call',method:'tools/call',params:{
   name:'pilah_context',arguments:{workspace:'/tmp'},_meta:meta()
  }});
  assert.equal(denied.result.resultType,'complete');
  assert.equal(denied.result.isError,true);

  const missingMeta=await ask({jsonrpc:'2.0',id:'missing',method:'tools/list',params:{}});
  assert.equal(missingMeta.error.code,-32602);
  const unsupported=await ask({jsonrpc:'2.0',id:'unsupported',method:'tools/list',params:{_meta:meta('2099-01-01')}});
  assert.equal(unsupported.error.code,-32022);
  assert.ok(unsupported.error.data.supported.includes('2026-07-28'));

  const legacyHandshake=await ask({jsonrpc:'2.0',id:'legacy-after-modern',method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'legacy',version:'1'}}});
  assert.equal(legacyHandshake.error.code,-32600);
 }finally{await close()}
});

test('legacy MCP results retain the pre-2026 wire shape without resultType',async()=>{
 const {ask,close}=spawnServer();
 try{
  const init=await ask({jsonrpc:'2.0',id:'legacy-init',method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'legacy',version:'1'}}});
  assert.equal(init.result.protocolVersion,'2025-11-25');
  const listed=await ask({jsonrpc:'2.0',id:'legacy-list',method:'tools/list',params:{}});
  assert.equal(listed.result.tools.length,4);
  assert.equal(listed.result.resultType,undefined);
  assert.equal(listed.result._meta,undefined);
 }finally{await close()}
});

test('dashboard resolves hook session metadata written to the shared user data fallback',async()=>{
 const pluginData=path.join(os.tmpdir(),'pilah-plugin-data-'+process.pid);
 const {temp,ask,close}=spawnServer({PILAH_DATA_DIR:undefined,PLUGIN_DATA:pluginData});
 try{
  const homeData=path.join(temp,'.config','pilah','data');
  const workspace=path.join(temp,'shared-workspace');
  fs.mkdirSync(workspace,{recursive:true});
  const config=path.join(temp,'.config','pilah');
  fs.mkdirSync(config,{recursive:true});
  fs.writeFileSync(path.join(config,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(workspace)],revoked:[]}));
  fs.mkdirSync(homeData,{recursive:true});
  const now=new Date().toISOString();
  fs.writeFileSync(path.join(homeData,'active-session.json'),JSON.stringify({
   updatedAt:now,
   latest:{conversationId:'shared-hook-session',workspacePaths:[workspace],cwd:workspace,updatedAt:now},
   byWorkspace:{[workspace]:{conversationId:'shared-hook-session',updatedAt:now}}
  }));
  fs.writeFileSync(path.join(homeData,'skill-guidance-status.json'),JSON.stringify({
   schema:'pilah-skill-guidance-status-v1',status:'disabled',conversation_hash:'redacted',skills:[],updated_at:now
  }));
  const init=await ask({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'dashboard-fallback',version:'1'}}});
  assert.equal(init.result.serverInfo.name,'pilah');
  const html=await ask({jsonrpc:'2.0',id:2,method:'resources/read',params:{uri:'ui://pilah/app.html'}});
  const body=html.result.contents[0].text;
  assert.match(body,/"status":"observed"/);
  assert.match(body,/"status":"disabled"/);
  assert.ok(body.includes('shared-workspace'));
  assert.ok(!body.includes(temp));
 }finally{
  await close();
  fs.rmSync(pluginData,{recursive:true,force:true});
 }
});


test('existing schema-v1 database is upgraded transactionally without losing stored rows',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-schema-upgrade-'));
  const dataDir=path.join(temp,'data');fs.mkdirSync(dataDir,{recursive:true});
  const dbFile=path.join(dataDir,'pilah.sqlite');
  const legacy=new Database(dbFile);
  try{
    legacy.exec(`
      CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      INSERT INTO meta(key,value) VALUES('schema_version','1');
      CREATE TABLE workspaces(id TEXT PRIMARY KEY,canonical_path TEXT UNIQUE NOT NULL,created_at TEXT NOT NULL);
      INSERT INTO workspaces(id,canonical_path,created_at) VALUES('ws-preserved','/preserved/project','2026-01-01T00:00:00.000Z');
      CREATE TABLE files(workspace_id TEXT NOT NULL,path TEXT NOT NULL,content_sha TEXT NOT NULL,language TEXT,bytes INTEGER NOT NULL,revision_id TEXT NOT NULL,PRIMARY KEY(workspace_id,path));
      INSERT INTO files(workspace_id,path,content_sha,language,bytes,revision_id) VALUES('ws-preserved','src/old.js','abc','javascript',12,'rev-old');
      CREATE TABLE telemetry(workspace_id TEXT NOT NULL,tool_name TEXT NOT NULL,action TEXT NOT NULL,raw_scope_tokens INTEGER NOT NULL DEFAULT 0,response_tokens INTEGER NOT NULL DEFAULT 0,tokens_saved INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
      INSERT INTO telemetry(workspace_id,tool_name,action,created_at) VALUES('ws-preserved','pilah_context','inspect','2026-01-01T00:00:00.000Z');
      CREATE TABLE incidents(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,title TEXT NOT NULL,root_cause TEXT NOT NULL,state TEXT NOT NULL,revision_id TEXT NOT NULL,related_paths_json TEXT NOT NULL,criteria_json TEXT NOT NULL,evidence_ids_json TEXT NOT NULL,created_at TEXT NOT NULL);
      INSERT INTO incidents(id,workspace_id,title,root_cause,state,revision_id,related_paths_json,criteria_json,evidence_ids_json,created_at)
        VALUES('incident-old','ws-preserved','Old incident','Unknown','open','rev-old','[]','[]','[]','2026-01-01T00:00:00.000Z');
      CREATE TABLE artifact_versions(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL,artifact_name TEXT NOT NULL,version_number INTEGER NOT NULL,content_sha TEXT NOT NULL,content TEXT NOT NULL,diff_from_previous TEXT,created_at TEXT NOT NULL);
      INSERT INTO artifact_versions(id,conversation_id,artifact_name,version_number,content_sha,content,created_at)
        VALUES('artifact-old','conversation-old','plan.md',1,'sha-old','preserved artifact','2026-01-01T00:00:00.000Z');
      CREATE TABLE recovery_checkpoints(workspace_id TEXT NOT NULL,conversation_id TEXT NOT NULL,revision_id TEXT,task_summary TEXT NOT NULL,completed_json TEXT NOT NULL,next_steps_json TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(workspace_id,conversation_id));
      INSERT INTO recovery_checkpoints(workspace_id,conversation_id,task_summary,completed_json,next_steps_json,created_at,updated_at)
        VALUES('ws-preserved','conversation-old','preserved checkpoint','[]','[]','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
      CREATE TABLE skill_recommendation_state(workspace_id TEXT NOT NULL,conversation_id TEXT NOT NULL,fingerprint TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(workspace_id,conversation_id));
      INSERT INTO skill_recommendation_state(workspace_id,conversation_id,fingerprint,updated_at)
        VALUES('ws-preserved','conversation-old','fingerprint','2026-01-01T00:00:00.000Z');
    `);
  }finally{legacy.close()}
  try{
    const store=new Store(dataDir);
    try{
      assert.equal(store.get("SELECT value FROM meta WHERE key='schema_version'").value,'3');
      assert.equal(store.get('PRAGMA user_version').user_version,3);
      assert.equal(store.get("SELECT canonical_path FROM workspaces WHERE id='ws-preserved'").canonical_path,'/preserved/project');
      assert.equal(store.get("SELECT content_sha FROM files WHERE path='src/old.js'").content_sha,'abc');
      assert.equal(store.get("SELECT title FROM incidents WHERE id='incident-old'").title,'Old incident');
      assert.equal(store.get("SELECT content FROM artifact_versions WHERE id='artifact-old'").content,'preserved artifact');
      assert.equal(store.get("SELECT task_summary FROM recovery_checkpoints WHERE conversation_id='conversation-old'").task_summary,'preserved checkpoint');
      assert.equal(store.get("SELECT injection_count FROM skill_recommendation_state WHERE conversation_id='conversation-old'").injection_count,1);
      assert.ok(store.get("SELECT name FROM sqlite_master WHERE type='table' AND name='task_activity'"));
      assert.ok(store.get("SELECT name FROM pragma_table_info('telemetry') WHERE name='scan_duration_ms'"));
    }finally{store.close()}
    const reopened=new Store(dataDir);
    try{
      assert.equal(reopened.get("SELECT value FROM meta WHERE key='schema_version'").value,'3');
      assert.equal(reopened.get("SELECT COUNT(*) AS n FROM workspaces WHERE id='ws-preserved'").n,1);
    }finally{reopened.close()}
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
});

test('dashboard shows hook activity before an authorized workspace is indexed',async()=>{
 const {temp,ask,close}=spawnServer();
 try{
  const workspace=path.join(temp,'fresh-workspace');
  fs.mkdirSync(workspace,{recursive:true});
  const config=path.join(temp,'.config','pilah');
  fs.mkdirSync(config,{recursive:true});
  fs.writeFileSync(path.join(config,'allowed-workspaces.json'),JSON.stringify({version:1,allowed:[fs.realpathSync(workspace)],revoked:[]}));
  const data=path.join(temp,'db');
  fs.mkdirSync(path.join(data,'hook-events'),{recursive:true});
  const now=new Date().toISOString();
  fs.writeFileSync(path.join(data,'active-session.json'),JSON.stringify({
   updatedAt:now,
   latest:{conversationId:'fresh-hook-session',workspacePaths:[workspace],cwd:workspace,lastHookEvent:'PreInvocation',updatedAt:now},
   byWorkspace:{[workspace]:{conversationId:'fresh-hook-session',updatedAt:now}}
  }));
  fs.writeFileSync(path.join(data,'hook-events',Date.now()+'-12345678-1234-4234-8234-123456789abc.json'),JSON.stringify({
   id:'12345678-1234-4234-8234-123456789abc',timestamp:now,event:'PreInvocation',
   conversation_hash:createHash('sha256').update('fresh-hook-session').digest('hex'),tool_name:null,outcome:'started'
  }));
  const html=await ask({jsonrpc:'2.0',id:1,method:'resources/read',params:{uri:'ui://pilah/app.html'}});
  const body=html.result.contents[0].text;
  assert.ok(body.includes('Recent hook observations'));
  assert.ok(body.includes('PreInvocation'));
  assert.ok(body.includes('fresh-workspace'));
  assert.ok(!body.includes(temp),'Dashboard must not disclose absolute workspace or home paths');
  assert.ok(body.includes('No index data')||body.includes('No source index'));
 }finally{await close()}
});
