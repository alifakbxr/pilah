import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readRuntimeStatus,writeRuntimeStatus} from '../src/hook-status.mjs';

test('runtime status is bounded, private and excludes raw conversation IDs and workspace paths',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-hook-status-'));
 const data=path.join(root,'data');
 try{
  const saved=writeRuntimeStatus(data,{state:'Analyzing',activity:'Analyzing impact',conversationId:'conv-private-123',workspaceRoot:'/home/user/secret-repo'});
  assert.equal(saved.state,'Analyzing');
  assert.equal(saved.workspace_name,'secret-repo');
  const read=readRuntimeStatus(data);
  assert.equal(read.state,'Analyzing');
  assert.equal(read.activity,'Analyzing impact');
  const raw=fs.readFileSync(path.join(data,'pilah-runtime-status.json'),'utf8');
  assert.ok(!raw.includes('conv-private-123'));
  assert.ok(!raw.includes('/home/user/secret-repo'));
  if(process.platform!=='win32')assert.equal(fs.statSync(path.join(data,'pilah-runtime-status.json')).mode&0o777,0o600);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('invalid runtime state falls back to Idle',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-hook-status-invalid-'));
 try{
  const result=writeRuntimeStatus(root,{state:'RawPromptLeak',activity:'ok'});
  assert.equal(result.state,'Idle');
  assert.equal(readRuntimeStatus(root).state,'Idle');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
