import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

test('combined PreInvocation hook records Continue Chat heartbeat and guidance status in one process',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-preinvoke-'));
  const home=path.join(root,'home'),data=path.join(root,'plugin-data'),workspace=path.join(root,'workspace');
  fs.mkdirSync(home,{recursive:true});fs.mkdirSync(workspace,{recursive:true});
  try{
    const result=spawnSync(process.execPath,['scripts/pre-invocation-hook.mjs'],{
      cwd:process.cwd(),
      env:{...process.env,HOME:home,USERPROFILE:home,PILAH_DATA_DIR:data},
      input:JSON.stringify({hookEventName:'PreInvocation',conversationId:'continue-chat-12345678',
        workspacePaths:[workspace],cwd:workspace,lastUserInput:'lanjutkan'}),
      encoding:'utf8',timeout:5000
    });
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{});
    const active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.equal(active.latest.conversationId,'continue-chat-12345678');
    assert.equal(active.latest.workspacePaths[0],workspace);
    const status=JSON.parse(fs.readFileSync(path.join(data,'skill-guidance-status.json'),'utf8'));
    assert.equal(status.status,'disabled');
    assert.ok(status.updated_at);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});


test('PostInvocation refreshes the same Continue Chat session and records host invocation metadata',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-postinvoke-'));
  const home=path.join(root,'home'),data=path.join(root,'plugin-data'),workspace=path.join(root,'workspace');
  fs.mkdirSync(home,{recursive:true});fs.mkdirSync(workspace,{recursive:true});
  try{
    const result=spawnSync(process.execPath,['scripts/hook.mjs'],{
      cwd:process.cwd(),
      env:{...process.env,HOME:home,USERPROFILE:home,PILAH_DATA_DIR:data},
      input:JSON.stringify({hookEventName:'PostInvocation',conversationId:'continue-chat-12345678',
        workspacePaths:[workspace],cwd:workspace,invocationNum:4,initialNumSteps:9}),
      encoding:'utf8',timeout:5000
    });
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{});
    const active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.equal(active.latest.conversationId,'continue-chat-12345678');
    assert.equal(active.latest.lastHookEvent,'PostInvocation');
    assert.equal(active.latest.invocationNum,4);
    assert.equal(active.latest.initialNumSteps,9);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});
