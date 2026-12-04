import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {readContextSlices} from '../src/context-slices.mjs';

function workspace(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-slices-'));
 fs.mkdirSync(path.join(root,'src'),{recursive:true});
 fs.mkdirSync(path.join(root,'tests'),{recursive:true});
 fs.writeFileSync(path.join(root,'src','a.js'),Array.from({length:100},(_,i)=>i===10?"const API_KEY = 'sk-12345678901234567890';":`const line${i+1} = ${i+1};`).join('\n'));
 fs.writeFileSync(path.join(root,'tests','a.test.js'),'test one\ntest two\ntest three\n');
 fs.writeFileSync(path.join(root,'.env'),'SECRET=value\n');
 fs.writeFileSync(path.join(root,'src','binary.bin'),Buffer.from([0,1,2,3]));
 return {root,close:()=>fs.rmSync(root,{recursive:true,force:true})};
}

test('source slices return numbered bounded excerpts from multiple files and redact secrets',()=>{
 const f=workspace();
 try{
  const result=readContextSlices(f.root,['src/a.js:10-12','tests/a.test.js:1-2']);
  assert.equal(result.action,'slices');
  assert.equal(result.slices.length,2);
  assert.equal(result.slices[0].actual.start_line,10);
  assert.ok(result.slices[0].content.includes('   10  const line10'));
  assert.ok(result.slices[0].content.includes('[redacted possible secret-bearing line]'));
  assert.equal(JSON.stringify(result).includes('12345678901234567890'),false);
  assert.ok(result.slices[1].content.includes('    1  test one'));
  assert.equal(result.read_only,true);
 }finally{f.close()}
});

test('source slices enforce per-slice, aggregate and compact line budgets',()=>{
 const f=workspace();
 try{
  assert.throws(()=>readContextSlices(f.root,['src/a.js:1-81']),/per-slice limit/);
  assert.throws(()=>readContextSlices(f.root,['src/a.js:1-80','src/a.js:1-80','src/a.js:1-80']),/Aggregate slice line limit/);
  assert.throws(()=>readContextSlices(f.root,['src/a.js:1-41'],{compact:true}),/per-slice limit/);
  assert.throws(()=>readContextSlices(f.root,Array.from({length:7},()=> 'src/a.js:1-2')),/1 to 6/);
 }finally{f.close()}
});

test('source slices reject traversal, sensitive paths, binary files and invalid ranges',()=>{
 const f=workspace();
 try{
  assert.throws(()=>readContextSlices(f.root,['../outside.js:1-2']),/Blocked unsafe/);
  assert.throws(()=>readContextSlices(f.root,['.env:1-1']),/Sensitive or ignored/);
  assert.throws(()=>readContextSlices(f.root,['src/binary.bin:1-2']),/Binary files/);
  fs.symlinkSync(path.join(f.root,'src','a.js'),path.join(f.root,'src','linked.js'));
  assert.throws(()=>readContextSlices(f.root,['src/linked.js:1-2']),/Symlink/);
  assert.throws(()=>readContextSlices(f.root,['src/a.js:0-2']),/positive, ordered/);
  assert.throws(()=>readContextSlices(f.root,['src/a.js:9-2']),/positive, ordered/);
 }finally{f.close()}
});
