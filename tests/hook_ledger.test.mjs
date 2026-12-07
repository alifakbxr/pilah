import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {recordHookObservation,readHookObservations} from '../src/hook-ledger.mjs';
import {handleHookEvent} from '../scripts/hook.mjs';

function fixture(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-hook-ledger-'));
  const baseDir=path.join(root,'data');
  fs.mkdirSync(baseDir,{recursive:true,mode:0o700});
  return {root,baseDir,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}
const conversationId='a12b34cd-1234-4abc-8def-1234567890ab';

test('hook ledger records bounded lifecycle metadata without prompts or tool arguments',t=>{
  const x=fixture();t.after(x.cleanup);
  const row=recordHookObservation({
    hookEventName:'PostToolUse',conversationId,
    lastUserInput:'private prompt must not be persisted',
    toolCall:{name:'read_file',args:{path:'/private/secret.txt',contents:'secret'}}
  },{baseDir:x.baseDir});
  assert.equal(row.event,'PostToolUse');
  assert.equal(row.tool_name,'read_file');
  const rows=readHookObservations(x.baseDir,{conversationId});
  assert.equal(rows.length,1);
  assert.equal(rows[0].conversation_hash,createHash('sha256').update(conversationId).digest('hex'));
  assert.equal(rows[0].conversation_id,undefined);
  const raw=fs.readFileSync(path.join(x.baseDir,'hook-events',fs.readdirSync(path.join(x.baseDir,'hook-events'))[0]),'utf8');
  assert.doesNotMatch(raw,/private prompt|secret\.txt|contents/);
});

test('hook ledger rejects unknown events and filters conversations',t=>{
  const x=fixture();t.after(x.cleanup);
  assert.equal(recordHookObservation({hookEventName:'Unknown',conversationId},{baseDir:x.baseDir}),null);
  recordHookObservation({hookEventName:'SessionStart',conversationId},{baseDir:x.baseDir});
  recordHookObservation({hookEventName:'SessionStart',conversationId:'b12b34cd-1234-4abc-8def-1234567890ab'},{baseDir:x.baseDir});
  assert.equal(readHookObservations(x.baseDir,{conversationId}).length,1);
  assert.equal(readHookObservations(x.baseDir,{limit:1}).length,1);
});

test('hook handler records SessionStart, invocation boundaries, and supported tool events',t=>{
  const x=fixture();t.after(x.cleanup);
  const base={conversationId,workspacePaths:[],cwd:null};
  handleHookEvent({...base,hookEventName:'SessionStart'},{baseDir:x.baseDir});
  handleHookEvent({...base,hookEventName:'PreInvocation'},{baseDir:x.baseDir});
  handleHookEvent({...base,hookEventName:'PostToolUse',toolCall:{name:'read_file',args:{}}},{baseDir:x.baseDir});
  handleHookEvent({...base,hookEventName:'PostInvocation'},{baseDir:x.baseDir});
  const rows=readHookObservations(x.baseDir,{conversationId,limit:10});
  assert.equal(rows.length,4);
  assert.deepEqual(new Set(rows.map(x=>x.event)),new Set(['SessionStart','PreInvocation','PostInvocation','PostToolUse']));
});

test('hook ledger enforces private permissions on existing directories',t=>{
  const x=fixture();t.after(x.cleanup);
  fs.chmodSync(x.baseDir,0o755);
  recordHookObservation({hookEventName:'SessionStart',conversationId},{baseDir:x.baseDir});
  const dir=path.join(x.baseDir,'hook-events');
  if(process.platform!=='win32'){
    assert.equal(fs.statSync(x.baseDir).mode&0o077,0);
    assert.equal(fs.statSync(dir).mode&0o077,0);
  }
  fs.chmodSync(dir,0o755);
  recordHookObservation({hookEventName:'PostInvocation',conversationId},{baseDir:x.baseDir});
  if(process.platform!=='win32')assert.equal(fs.statSync(dir).mode&0o077,0);
});

test('hook ledger reader rejects a symlinked data directory',t=>{
  const x=fixture();t.after(x.cleanup);
  const target=path.join(x.root,'external');
  fs.mkdirSync(path.join(target,'hook-events'),{recursive:true});
  fs.symlinkSync(target,path.join(x.root,'linked-data'),'dir');
  assert.deepEqual(readHookObservations(path.join(x.root,'linked-data')),[]);
});
