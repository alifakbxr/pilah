import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {handleHookEvent} from '../scripts/hook.mjs';

test('PreInvocation refreshes the active session when continuing an existing conversation',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-continue-session-'));
  const data=path.join(root,'data');
  const workspace=path.join(root,'workspace');
  fs.mkdirSync(workspace,{recursive:true});
  try{
    handleHookEvent({hookEventName:'SessionStart',conversationId:'conversation-old',workspacePaths:[workspace],cwd:workspace},{baseDir:data});
    let active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.equal(active.latest.conversationId,'conversation-old');
    const initialHeartbeat=active.latest.updatedAt;
    await new Promise(resolve=>setTimeout(resolve,10));
    // The same conversation ID is also reused by Continue Chat.
    handleHookEvent({hookEventName:'PreInvocation',conversationId:'conversation-old',workspacePaths:[workspace],cwd:workspace},{baseDir:data});
    active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.notEqual(active.latest.updatedAt,initialHeartbeat);
    // Some host continuation payloads omit workspace metadata; retain the
    // previously observed workspace for the same conversation identity.
    handleHookEvent({hookEventName:'PreInvocation',conversationId:'conversation-old'},{baseDir:data});
    active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.deepEqual(active.latest.workspacePaths,[workspace]);
    assert.equal(active.latest.cwd,workspace);

    // Continue Chat can also resume a conversation without another SessionStart.
    handleHookEvent({hookEventName:'PreInvocation',conversationId:'conversation-continued',workspacePaths:[workspace],cwd:workspace},{baseDir:data});
    active=JSON.parse(fs.readFileSync(path.join(data,'active-session.json'),'utf8'));
    assert.equal(active.latest.conversationId,'conversation-continued');
    assert.equal(active.byWorkspace[workspace].conversationId,'conversation-continued');
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});
