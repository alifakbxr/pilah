import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {handleHookEvent} from '../scripts/hook.mjs';

test('PreInvocation refreshes the active session when continuing an existing conversation',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-continue-session-'));
  const data=path.join(root,'data');
  const workspace=path.join(root,'workspace');
  fs.mkdirSync(workspace,{recursive:true});
  try{
    handleHookEvent({hookEventName:'SessionStart',conversationId:'conversation-old',workspacePaths:[workspace],cwd:workspace},{baseDir:data});
    let active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.equal(active.latest.conversationId,'conversation-old');

    // Continue Chat can deliver a new invocation without another SessionStart.
    const result=handleHookEvent({hookEventName:'PreInvocation',conversationId:'conversation-continued',workspacePaths:[workspace],cwd:workspace},{baseDir:data});
    active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.equal(active.latest.conversationId,'conversation-continued');
    assert.equal(active.byWorkspace[workspace].conversationId,'conversation-continued');
    assert.deepEqual(result,{});
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});
