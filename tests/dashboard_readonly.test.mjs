import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {Database} from '../src/sqlite-compat.mjs';

test('opening the dashboard does not create or mutate a workspace record',async()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-dashboard-readonly-'));
  const data=path.join(home,'data');
  const workspace=path.join(home,'workspace');
  fs.mkdirSync(data,{recursive:true});
  fs.mkdirSync(workspace,{recursive:true});
  fs.mkdirSync(path.join(home,'.config','pilah'),{recursive:true});
  fs.writeFileSync(path.join(home,'.config','pilah','allowed-workspaces.json'),
    JSON.stringify({version:1,allowed:[workspace]}));
  fs.writeFileSync(path.join(data,'active-session.json'),JSON.stringify({
    latest:{conversationId:'dashboard-readonly-1234',workspacePaths:[workspace],cwd:workspace,updatedAt:new Date().toISOString()}
  }));

  const child=spawn(process.execPath,['src/mcp.mjs'],{
    cwd:process.cwd(),
    env:{...process.env,HOME:home,USERPROFILE:home,PILAH_DATA_DIR:data,PLUGIN_DATA:path.join(home,'plugin-data')},
    stdio:['pipe','pipe','pipe']
  });
  const lines=createInterface({input:child.stdout});
  const pending=[];
  lines.on('line',line=>{const resolve=pending.shift();if(resolve)resolve(JSON.parse(line))});
  const ask=request=>new Promise((resolve,reject)=>{
    pending.push(resolve);
    child.stdin.write(JSON.stringify(request)+'\n',error=>{if(error)reject(error)});
  });
  try{
    const init=await ask({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}}});
    assert.equal(init.result.protocolVersion,'2025-03-26');
    const read=await ask({jsonrpc:'2.0',id:2,method:'resources/read',params:{uri:'ui://pilah/app.html'}});
    assert.equal(read.result.contents[0].mimeType,'text/html;profile=mcp-app');
    const html=read.result.contents[0].text;
    assert.ok(html.includes('"registered":false'));
    assert.match(html,/"generated_at":"[^"]+"/);
    assert.ok(html.includes('id="refresh-dashboard"'),'dashboard must expose an explicit snapshot refresh control');
    assert.ok(html.includes('window.location.reload()'),'refresh must request a new server snapshot');
    assert.ok(html.includes('Content-Security-Policy'),'dashboard must enforce a strict CSP meta tag');
    assert.ok(html.includes(':focus-visible'),'dashboard must provide keyboard focus styles');
    assert.ok(html.includes('id="graph-legend"'),'dashboard must support dynamic graph legends');
    assert.ok(html.includes('id="hook-pipeline"'),'dashboard must display the 5-stage hook lifecycle pipeline');
    assert.ok(html.includes('id="hook-filters"'),'dashboard must provide interactive hook filter pills');
    assert.ok(html.includes('What PILAH did'),'dashboard hook table must explain what each hook event did');
    assert.ok(html.includes('id="task-reviews-table"'),'dashboard must expose Checker audit reviews');
    assert.ok(html.includes('"taskReviews":[]'),'snapshot must include taskReviews array');
    assert.ok(html.includes('"stale":0'),'snapshot evidence must track stale verdicts');
    assert.ok(html.includes('id="task-activity-table"'),'dashboard must expose persisted linked task activity');
  }finally{
    try{child.stdin.end()}catch{}
    try{child.kill()}catch{}
    await new Promise(resolve=>{
      if(child.exitCode!==null)return resolve();
      child.once('close',resolve);
      setTimeout(resolve,1000);
    });
    lines.close();
  }

  const dbFile=path.join(data,'pilah.sqlite');
  const db=new Database(dbFile);
  try{
    const count=db.prepare('SELECT COUNT(*) AS n FROM workspaces').get().n;
    assert.equal(count,0,'dashboard reads session state but must not register the workspace');
  }finally{db.close();fs.rmSync(home,{recursive:true,force:true})}
});

test('hooks.json does not duplicate hook.mjs execution for read_file',()=>{
  const hooks=JSON.parse(fs.readFileSync(new URL('../hooks.json',import.meta.url),'utf8'));
  const postTool=hooks['pilah-session-telemetry'].PostToolUse||[];
  const readFileHookRuns=postTool
    .filter(entry=>new RegExp('^(?:'+entry.matcher+')$').test('read_file'))
    .flatMap(entry=>entry.hooks||[])
    .filter(h=>String(h.command).includes('scripts/file-hook.mjs'));
  assert.equal(readFileHookRuns.length,1,'read_file must invoke scripts/file-hook.mjs exactly once');
});
