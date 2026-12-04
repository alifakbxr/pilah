#!/usr/bin/env node
import fs from 'node:fs';
import pkg from '../package.json' with {type:'json'};
import path from 'node:path';
import readline from 'node:readline';
import {Engine} from './engine.mjs';
import {getListedTools,validateArgs} from './tools.mjs';
import {dataDir,getA2AMode,getCompactMode,getAutoTrustMode,loadAllowlist,loadAntigravityWorkspaces,requireAuthorizedWorkspace} from './security.mjs';
import {getSessionTokenUsage} from './tokens.mjs';
import {classifyMcpFailure} from './mcp-diagnostics.mjs';
import {getMcpAppHtml} from './mcp-app.mjs';
import {readSkillGuidanceStatus} from './hook-status.mjs';

const server={name:'pilah',version:pkg.version}, engine=new Engine();
// Preserve earlier IDE handshakes while supporting the shared stdio
// tools/resources subset through 2025-11-25. Older draft 2024-10-07 stays
// supported for existing installations; no tasks, HTTP or 2026 discovery.
const MCP_PROTOCOL='2024-11-05';
const MCP_PROTOCOLS=new Set(['2024-10-07','2024-11-05','2025-03-26','2025-06-18','2025-11-25']);
const io=readline.createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false});
const answer=(id,result,error)=>{
  const message={jsonrpc:'2.0',id,...(error?{error:{code:error.code||-32603,message:String(error.message||error).slice(0,300),...(error.data?{data:error.data}:{})}}:{result})};
  process.stdout.write(JSON.stringify(message)+'\n');
};

const RESOURCES = [
  {uri:'ui://pilah/app.html',name:'PILAH Dashboard App',description:'Read-only UI reference; not live workspace graph, plugin health, permissions, or model token usage.',mimeType:'text/html;profile=mcp-app'},
  {uri:'pilah://status',name:'PILAH Status',description:'Current PILAH modes and redacted workspace counts; no local paths.',mimeType:'application/json'},
  {uri:'pilah://tokens/session',name:'PILAH Session Diagnostics',description:'Local session event counts only; model token totals require official Antigravity CLI JSON output.',mimeType:'application/json'},
  {uri:'pilah://workspace/summary',name:'PILAH Workspace Summary',description:'Active workspace graph coverage and estimated source inventory; not model token usage.',mimeType:'application/json'},
  {uri:'pilah://side-questions',name:'PILAH Side Questions',description:'Recorded Antigravity side questions (/btw) and exploration notes.',mimeType:'application/json'},
];

function getActiveSession(){
  try{
    const file=path.join(engine.store.base,'active-session.json');
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>128*1024)return null;
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    // This stdio server is shared across sessions. Never infer a calling client's
    // session when recent parent/subagent or other project IDs coexist.
    const identities=new Set(Object.values(data?.byWorkspace||{}).map(x=>x?.conversationId).filter(Boolean));
    if(identities.size>1)return null;
    const active=data?.latest;
    const workspace=active?.workspacePaths?.[0] || active?.cwd;
    return active?.conversationId && workspace ? {conversationId:active.conversationId,workspace} : null;
  }catch{return null}
}
function readResource(uri){
  if(uri==='ui://pilah/app.html'){
    return {type:'html',html:getMcpAppHtml()};
  }
  if(uri.replace(/^a2a:\/\//,'pilah://')==='pilah://status'){
    return {
      name:'pilah',
      version:server.version,
      mode:getA2AMode(),
      compact_mode:getCompactMode(),
      auto_trust:getAutoTrustMode(),
      data_dir_configured:fs.existsSync(dataDir()),
      authorized_workspace_count:loadAllowlist().length,
      antigravity_workspace_count:loadAntigravityWorkspaces().length,
      active_workspace_authorized:(()=>{
        const active=getActiveSession();
        if(!active)return false;
        try{requireAuthorizedWorkspace(active.workspace);return true}catch{return false}
      })(),
    };
  }
  if(uri.replace(/^a2a:\/\//,'pilah://')==='pilah://tokens/session'){
    const active=getActiveSession();
    if(!active)return {status:'unavailable',reason:'No active session found'};
    requireAuthorizedWorkspace(active.workspace);
    return getSessionTokenUsage(active.conversationId,{workspace:active.workspace,dataDirPath:engine.store.base})||{status:'unavailable',reason:'No session transcript found'};
  }
  if(uri.replace(/^a2a:\/\//,'pilah://')==='pilah://side-questions'){
    const active=getActiveSession();
    if(!active?.conversationId || !active?.workspace) return {status:'no_active_session',side_questions:[]};
    const root=requireAuthorizedWorkspace(active.workspace);
    const wsId=engine.store.register(root);
    return {side_questions:engine.store.listSideQuestions({workspaceId:wsId,conversationId:active.conversationId,limit:20})};
  }
  if(uri.replace(/^a2a:\/\//,'pilah://')==='pilah://workspace/summary'){
    const activeWs=getActiveSession()?.workspace;
    if(!activeWs)return {status:'no_active_workspace',reason:'Open an authorized workspace in a session first.'};
    return engine.context({workspace:activeWs,action:'inspect'});
  }
  throw Object.assign(new Error('Resource not found'),{code:-32002});
}

function route(req){
  if(req?.jsonrpc!=='2.0'||typeof req.method!=='string')throw Object.assign(new Error('Invalid JSON-RPC request'),{code:-32600});
  switch(req.method){
    case 'initialize':{
      const requested=req.params?.protocolVersion??MCP_PROTOCOL;
      if(!MCP_PROTOCOLS.has(requested))throw Object.assign(new Error('Unsupported MCP protocol version'),{code:-32602,data:{requested:typeof requested==='string'?requested.slice(0,40):null,supported:[...MCP_PROTOCOLS]}});
      return {protocolVersion:requested,capabilities:{tools:{listChanged:false},resources:{subscribe:false,listChanged:false}},serverInfo:server};
    }
    case 'ping':return {};
    case 'tools/list':{
      const tools=getListedTools().map(t=>{
        if(t.name==='pilah_context'){
          return {
            ...t,
            _meta:{
              ui:{resourceUri:'ui://pilah/app.html'},
              'com.google.antigravity/ui':{
                entrypoints:[
                  {type:'aux_pane',title:'PILAH Dashboard'}
                ]
              }
            }
          };
        }
        return t;
      });
      return {tools};
    }
    case 'tools/call':{
      const {name,arguments:args={}}=req.params||{};validateArgs(name,args);
      let result;
      switch(name){
        case 'pilah_context':
        case 'a2a_context':
        case 'verifykit_context':result=engine.context(args);break;
        case 'pilah_impact':
        case 'a2a_impact':
        case 'verifykit_impact':result=engine.impact(args);break;
        case 'pilah_verify':
        case 'a2a_verify':
        case 'verifykit_verify':result=engine.verify(args);break;
        case 'pilah_evidence':
        case 'a2a_evidence':
        case 'verifykit_evidence':result=engine.evidence(args);break;
        default:throw new Error('Unknown tool: '+name);
      }
      const text=JSON.stringify(result);
      if(!text)throw new Error('Empty tool response');
      if(Buffer.byteLength(text,'utf8')>64*1024)throw new Error('MCP response exceeds 64 KiB. Narrow the file list, query, or diff range.');
      return {content:[{type:'text',text}],isError:false};
    }
    case 'resources/list':return {resources:RESOURCES};
    case 'resources/read':{
      const uri=req.params?.uri;
      if(typeof uri!=='string'||!uri)throw Object.assign(new Error('Missing resource uri'),{code:-32602});
      const payload=readResource(uri);
      if(payload?.type==='html'){
        return {contents:[{uri,mimeType:'text/html;profile=mcp-app',text:payload.html}]};
      }
      const content=JSON.stringify(payload);
      if(Buffer.byteLength(content,'utf8')>64*1024)throw new Error('MCP resource response exceeds 64 KiB');
      return {contents:[{uri,mimeType:'application/json',text:content}]};
    }
    case 'prompts/list':return {prompts:[]};
    default:throw Object.assign(new Error('Method not found'),{code:-32601});
  }
}
io.on('line',(line)=>{
  if(!line.trim())return;
  if(line.length>180000){answer(null,null,{code:-32600,message:'Request too large'});return}
  let req;
  try{req=JSON.parse(line)}catch{answer(null,null,{code:-32700,message:'Parse error'});return}
  if(!req || typeof req!=='object' || Array.isArray(req)){answer(null,null,{code:-32600,message:'Invalid JSON-RPC request'});return}
  if(req.id!==undefined && req.id!==null && typeof req.id!=='string' && typeof req.id!=='number'){
    answer(null,null,{code:-32600,message:'Invalid JSON-RPC id'});return;
  }
  // JSON-RPC notifications have no response and MUST NOT run data-changing tool handlers.
  if(req.id===undefined)return;
  try{answer(req.id,route(req))}catch(e){
    if(req.method==='tools/call'){answer(req.id,{content:[{type:'text',text:JSON.stringify(classifyMcpFailure(req.params?.name,e))}],isError:true});return}
    if(req.method==='resources/read' && e?.code!==-32002 && e?.code!==-32602){
      const safe=classifyMcpFailure('resources/read',e);
      answer(req.id,null,{code:-32000,message:safe.code+': '+safe.message});return;
    }
    answer(req.id,null,e);
  }
});
const shutdown=()=>{try{engine.close()}catch{}process.exit(0)};
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);
io.on('close',()=>{try{engine.close()}catch{}});
