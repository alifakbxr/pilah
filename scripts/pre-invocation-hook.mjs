#!/usr/bin/env node
import fs from 'node:fs';
import {dataDir} from '../src/security.mjs';
import {handleSessionHookEvent} from '../src/hook-session.mjs';
import {recommendSkillGuidance} from '../src/skill-guidance.mjs';
import {writeSkillGuidanceStatus} from '../src/hook-status.mjs';

const base=dataDir();
let payload={};
try{
  const chunks=[],buffer=Buffer.alloc(16384);let bytes=0;
  for(;;){
    const n=fs.readSync(0,buffer,0,buffer.length,null);
    if(!n)break;
    bytes+=n;
    if(bytes>256*1024)throw Error('Hook payload exceeds safe limit');
    chunks.push(Buffer.from(buffer.subarray(0,n)));
  }
  payload=Buffer.concat(chunks).toString('utf8').trim()?JSON.parse(Buffer.concat(chunks).toString('utf8')):{};
  const session=handleSessionHookEvent(payload,{baseDir:base});
  const guidance=recommendSkillGuidance(payload,base,{
    onStatus:status=>writeSkillGuidanceStatus(base,status)
  });
  const injectSteps=[...(Array.isArray(session?.injectSteps)?session.injectSteps:[]),
    ...(Array.isArray(guidance?.injectSteps)?guidance.injectSteps:[])];
  process.stdout.write(JSON.stringify(injectSteps.length?{...session,injectSteps}:{...session})+'');
}catch{
  try{writeSkillGuidanceStatus(base,{status:'error',conversationId:payload?.conversationId})}catch{}
  process.stdout.write('{}');
}
