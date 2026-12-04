#!/usr/bin/env node
import fs from 'node:fs';
import {dataDir} from '../src/security.mjs';
import {recommendSkillGuidance} from '../src/skill-guidance.mjs';
import {writeSkillGuidanceStatus} from '../src/hook-status.mjs';

const base=dataDir();
let payload={};
try{
 const chunks=[],buffer=Buffer.alloc(16384);let bytes=0;
 for(;;){const n=fs.readSync(0,buffer,0,buffer.length,null);if(!n)break;bytes+=n;if(bytes>128*1024)throw Error('Hook payload exceeds safe limit');chunks.push(Buffer.from(buffer.subarray(0,n)))}
 const raw=Buffer.concat(chunks).toString('utf8');
 payload=raw.trim()?JSON.parse(raw):{};
 const result=recommendSkillGuidance(payload,base,{onStatus:status=>writeSkillGuidanceStatus(base,status)});
 process.stdout.write(JSON.stringify(result)+'\\n');
}catch{
 try{writeSkillGuidanceStatus(base,{status:'error',conversationId:payload?.conversationId})}catch{}
 process.stdout.write('{}\\n');
}
