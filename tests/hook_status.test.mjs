import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readSkillGuidanceStatus,writeSkillGuidanceStatus} from '../src/hook-status.mjs';

test('skill guidance status is bounded, private and excludes prompts and local paths',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-hook-status-'));
 const data=path.join(root,'data');
 try{
  const saved=writeSkillGuidanceStatus(data,{status:'recommended',conversationId:'conv-private-123',skills:['laravel-api','vue-ui']});
  assert.equal(saved.status,'recommended');
  assert.equal(saved.skills.length,2);
  const read=readSkillGuidanceStatus(data);
  assert.equal(read.status,'recommended');
  assert.deepEqual(read.skills,['laravel-api','vue-ui']);
  const raw=fs.readFileSync(path.join(data,'skill-guidance-status.json'),'utf8');
  assert.ok(!raw.includes('conv-private-123'));
  assert.ok(!raw.includes('prompt'));
  assert.ok(!raw.includes(root));
  if(process.platform!=='win32')assert.equal(fs.statSync(path.join(data,'skill-guidance-status.json')).mode&0o777,0o600);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('invalid guidance status is reduced to a safe error state',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-hook-status-invalid-'));
 try{
  const result=writeSkillGuidanceStatus(root,{status:'raw prompt content',skills:['../../secret']});
  assert.equal(result.status,'error');
  assert.deepEqual(result.skills,[]);
  assert.equal(readSkillGuidanceStatus(root).status,'error');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
