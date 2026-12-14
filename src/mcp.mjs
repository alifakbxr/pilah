#!/usr/bin/env node
import fs from 'node:fs';
import pkg from '../package.json' with {type:'json'};
import path from 'node:path';
import readline from 'node:readline';
import {Engine} from './engine.mjs';
import {getListedTools,validateArgs} from './tools.mjs';
import {dataDir,getHomeDir,getPilahMode,getCompactMode,getAutoTrustMode,loadAllowlist,loadAntigravityWorkspaces,requireAuthorizedWorkspace} from './security.mjs';
import {getSessionTokenUsage} from './tokens.mjs';
import {classifyMcpFailure} from './mcp-diagnostics.mjs';
import {readRuntimeStatus,writeRuntimeStatus} from './hook-status.mjs';
import {STATUS_APP_URI,STATUS_APP_MIME,buildStatusSnapshot,renderStatusAppHtml} from './mcp-status-app.mjs';

const server={name:'pilah',version:pkg.version}, engine=new Engine();
const LEGACY_PROTOCOL='2024-11-05';
const LEGACY_PROTOCOLS=['2024-10-07','2024-11-05','2025-03-26','2025-06-18','2025-11-25'];
const MODERN_PROTOCOL='2026-07-28';
const SUPPORTED_PROTOCOLS=[MODERN_PROTOCOL,...LEGACY_PROTOCOLS];
const META_PROTOCOL='io.modelcontextprotocol/protocolVersion';
const META_CLIENT_INFO='io.modelcontextprotocol/clientInfo';
const META_CLIENT_CAPABILITIES='io.modelcontextprotocol/clientCapabilities';
const META_SERVER_INFO='io.modelcontextprotocol/serverInfo';
// One stdio process represents one client connection. The opening request pins
// the connection to a protocol era; modern requests remain stateless per-call.
let connectionEra=null;
let legacyProtocolVersion=null;
const io=readline.createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false});
const answer=(id,result,error,method)=>{
  const modern=connectionEra==='modern'&&!error;
  const cacheable=modern&&['tools/list','prompts/list','resources/list','resources/read'].includes(method);
  const cacheHints=cacheable?{
    ttlMs:method==='resources/read'?0:300000,
    cacheScope:method==='resources/read'?'private':'public'
  }:{};
  const payload=modern?{
    ...result,
    ...cacheHints,
    resultType:'complete',
    _meta:{...(result?._meta||{}),[META_SERVER_INFO]:server}
  }:result;
  const message={jsonrpc:'2.0',id,...(error?{error:{code:error.code||-32603,message:String(error.message||error).slice(0,300),...(error.data?{data:error.data}:{})}}:{result:payload})};
  process.stdout.write(JSON.stringify(message)+'\n');
};

const RESOURCES = [
  {uri:'pilah://status',name:'PILAH Status',description:'Current PILAH modes and redacted workspace counts; no local paths.',mimeType:'application/json'},
  {uri:'pilah://tokens/session',name:'PILAH Session Diagnostics',description:'Local session event counts only; model token totals require official Antigravity CLI JSON output.',mimeType:'application/json'},
  {uri:'pilah://workspace/summary',name:'PILAH Workspace Summary',description:'Active workspace graph coverage and estimated source inventory; not model token usage.',mimeType:'application/json'},
  {uri:'pilah://side-questions',name:'PILAH Side Questions',description:'Recorded Antigravity side questions (/btw) and exploration notes.',mimeType:'application/json'},
  {uri:STATUS_APP_URI,name:'PILAH Inline Status',description:'Lightweight interactive inline status view for PILAH runtime state; no external network or raw prompts.',mimeType:STATUS_APP_MIME,_meta:{ui:{prefersBorder:false}}},
];

function normalizeWorkspaceKey(value){
  if(typeof value!=='string'||!value||!path.isAbsolute(value))return null;
  try{return fs.realpathSync(value)}catch{return path.resolve(value)}
}

function getActiveSession(preferredWorkspace=null){
  const bases=[...new Set([engine.store.base,dataDir(),path.join(getHomeDir(),'.config','pilah','data')])];
  const targetWs=normalizeWorkspaceKey(preferredWorkspace);
  const matched=[];
  const records=[];
  for(const base of bases){
    try{
      const file=path.join(base,'active-session.json'),stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024)continue;
      const data=JSON.parse(fs.readFileSync(file,'utf8'));
      const byWorkspace=data?.byWorkspace&&typeof data.byWorkspace==='object'?data.byWorkspace:{};
      if(targetWs){
        for(const [ws,info] of Object.entries(byWorkspace)){
          if(typeof info?.conversationId!=='string'||!info.conversationId)continue;
          if(normalizeWorkspaceKey(ws)===targetWs){
            matched.push({conversationId:info.conversationId,workspace:ws,modelName:null,updatedAt:info.updatedAt||data.updatedAt||null});
          }
        }
      }
      const active=data?.latest;
      if(typeof active?.conversationId!=='string'||!active.conversationId)continue;
      const candidates=[...(Array.isArray(active.workspacePaths)?active.workspacePaths:[]),active.cwd,
        ...Object.entries(byWorkspace).filter(([,v])=>v?.conversationId===active.conversationId).map(([workspace])=>workspace)]
        .filter((value,index,array)=>typeof value==='string'&&value&&array.indexOf(value)===index);
      const workspace=candidates.find(value=>path.isAbsolute(value));
      if(workspace){
        const rec={conversationId:active.conversationId,workspace,
          modelName:typeof active.modelName==='string'?active.modelName:null,
          updatedAt:active.updatedAt||data.updatedAt||byWorkspace[workspace]?.updatedAt||null};
        records.push(rec);
        if(targetWs&&candidates.some(c=>normalizeWorkspaceKey(c)===targetWs))matched.push(rec);
      }
    }catch{}
  }
  if(targetWs){
    matched.sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
    return matched[0]||null;
  }
  records.sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
  return records[0]||null;
}
function readResource(uri){
  if(uri==='pilah://status'){
    return {
      name:'pilah',version:server.version,mode:getPilahMode(),compact_mode:getCompactMode(),
      auto_trust:getAutoTrustMode(),data_dir_configured:fs.existsSync(dataDir()),
      authorized_workspace_count:loadAllowlist().length,
      antigravity_workspace_count:loadAntigravityWorkspaces().length,
      active_workspace_authorized:(()=>{
        const active=getActiveSession();
        if(!active)return false;
        try{requireAuthorizedWorkspace(active.workspace);return true}catch{return false}
      })(),
    };
  }
  if(uri==='pilah://tokens/session'){
    const active=getActiveSession();
    if(!active)return {status:'unavailable',reason:'No active session found'};
    requireAuthorizedWorkspace(active.workspace);
    return getSessionTokenUsage(active.conversationId,{workspace:active.workspace,dataDirPath:engine.store.base})||{status:'unavailable',reason:'No session transcript found'};
  }
  if(uri==='pilah://side-questions'){
    const active=getActiveSession();
    if(!active?.conversationId || !active?.workspace)return {status:'no_active_session',side_questions:[]};
    const root=requireAuthorizedWorkspace(active.workspace);
    const wsId=engine.store.register(root);
    return {side_questions:engine.store.listSideQuestions({workspaceId:wsId,conversationId:active.conversationId,limit:20})};
  }
  if(uri==='pilah://workspace/summary'){
    const activeWs=getActiveSession()?.workspace;
    if(!activeWs)return {status:'no_active_workspace',reason:'Open an authorized workspace in a session first.'};
    return engine.context({workspace:activeWs,action:'inspect'});
  }
  if(uri===STATUS_APP_URI){
    const active=getActiveSession();
    const runtime=readRuntimeStatus(engine.store.base,{conversationId:active?.conversationId||null});
    let authorized=false;
    if(active?.workspace){try{requireAuthorizedWorkspace(active.workspace);authorized=true}catch{authorized=false}}
    return {__rawHtml:renderStatusAppHtml(buildStatusSnapshot({runtime,workspaceAuthorized:authorized,mode:getPilahMode()}))};
  }
  throw Object.assign(new Error('Resource not found'),{code:-32002});
}

function protocolError(requested){
  return Object.assign(new Error('Unsupported protocol version'),{
    code:-32022,
    data:{supported:SUPPORTED_PROTOCOLS,requested:typeof requested==='string'?requested.slice(0,40):null}
  });
}
function selectModernRequest(req){
  const meta=req?.params?._meta;
  if(!meta||typeof meta!=='object'||Array.isArray(meta))throw Object.assign(new Error('Modern MCP requests require params._meta'),{code:-32602});
  const requested=meta[META_PROTOCOL];
  if(typeof requested!=='string')throw Object.assign(new Error('Missing MCP protocol version metadata'),{code:-32602});
  if(requested!==MODERN_PROTOCOL)throw protocolError(requested);
  const capabilities=meta[META_CLIENT_CAPABILITIES];
  if(!capabilities||typeof capabilities!=='object'||Array.isArray(capabilities))throw Object.assign(new Error('Missing or invalid client capabilities metadata'),{code:-32602});
  const clientInfo=meta[META_CLIENT_INFO];
  if(clientInfo!==undefined&&(!clientInfo||typeof clientInfo!=='object'||Array.isArray(clientInfo)||
    typeof clientInfo.name!=='string'||typeof clientInfo.version!=='string')){
    throw Object.assign(new Error('Invalid client identity metadata'),{code:-32602});
  }
  if(connectionEra==='legacy')throw Object.assign(new Error('This connection selected the legacy MCP protocol era'),{code:-32600});
  connectionEra='modern';
  return requested;
}
function modernCapabilities(){
  return {tools:{},resources:{},prompts:{}};
}

function route(req){
  if(req?.jsonrpc!=='2.0'||typeof req.method!=='string')throw Object.assign(new Error('Invalid JSON-RPC request'),{code:-32600});
  if(req.method==='initialize'){
    if(connectionEra==='modern')throw Object.assign(new Error('Modern MCP connections do not use initialize'),{code:-32600});
    const requested=req.params?.protocolVersion??LEGACY_PROTOCOL;
    if(!LEGACY_PROTOCOLS.includes(requested))throw Object.assign(new Error('Unsupported MCP protocol version'),{code:-32602,data:{requested:typeof requested==='string'?requested.slice(0,40):null,supported:LEGACY_PROTOCOLS}});
    connectionEra='legacy';
    legacyProtocolVersion=requested;
    return {protocolVersion:requested,capabilities:{tools:{listChanged:false},resources:{subscribe:false,listChanged:false}},serverInfo:server};
  }
  if(req.method==='server/discover'){
    selectModernRequest(req);
    return {
      supportedVersions:SUPPORTED_PROTOCOLS,
      capabilities:modernCapabilities(),
      _meta:{[META_SERVER_INFO]:server},
      ttlMs:3600000,
      cacheScope:'public',
      instructions:'PILAH provides local-first, native-first code intelligence, bounded context planning, impact analysis, task continuity and evidence-scoped verification. Antigravity remains responsible for execution, permissions and agent selection.',
    };
  }
  if(req.params?._meta!==undefined){
    selectModernRequest(req);
  }else if(connectionEra==='modern'){
    throw Object.assign(new Error('Modern MCP requests require per-request protocol metadata'),{code:-32602});
  }else if(connectionEra===null){
    // Preserve the historical permissive stdio behavior for older hosts that
    // omit initialize. A modern client must use server/discover or _meta.
    connectionEra='legacy';
    legacyProtocolVersion=LEGACY_PROTOCOL;
  }
  switch(req.method){
    case 'ping':return {};
    case 'tools/list':{
      return {tools:getListedTools()};
    }
    case 'tools/call':{
      const {name,arguments:args={}}=req.params||{};validateArgs(name,args);
      const t0=Date.now();
      let result;
      const wsRoot=typeof args.workspace==='string'?args.workspace:null;
      const convId=getActiveSession(wsRoot)?.conversationId||null;
      const statusBase=engine.store.base;
      try{
        if(name==='pilah_context')writeRuntimeStatus(statusBase,{state:'Preparing Context',activity:'Gathering codebase context: '+(args.action||'inspect'),conversationId:convId,workspaceRoot:wsRoot,source:'mcp:tools/call'});
        else if(name==='pilah_impact')writeRuntimeStatus(statusBase,{state:'Analyzing',activity:'Analyzing blast radius & cross-file impact',conversationId:convId,workspaceRoot:wsRoot,source:'mcp:tools/call'});
        else if(name==='pilah_verify')writeRuntimeStatus(statusBase,{state:'Verifying',activity:'Verifying evidence & criteria: '+(args.operation||'verify'),conversationId:convId,workspaceRoot:wsRoot,source:'mcp:tools/call'});
        else if(name==='pilah_evidence')writeRuntimeStatus(statusBase,{state:'Executing',activity:'Updating task evidence: '+(args.operation||'task'),conversationId:convId,workspaceRoot:wsRoot,source:'mcp:tools/call'});
      }catch{}
      switch(name){
        case 'pilah_context':result=engine.context(args);break;
        case 'pilah_impact':result=engine.impact(args);break;
        case 'pilah_verify':result=engine.verify(args);break;
        case 'pilah_evidence':result=engine.evidence(args);break;
        default:throw new Error('Unknown tool: '+name);
      }
      const durationMs=Date.now()-t0;
      const text=JSON.stringify(result);
      if(!text)throw new Error('Empty tool response');
      if(Buffer.byteLength(text,'utf8')>64*1024)throw new Error('MCP response exceeds 64 KiB. Narrow the file list, query, or diff range.');
      try{
        writeRuntimeStatus(statusBase,{
          state:name==='pilah_verify'?'Completed':'Waiting',
          activity:`${name} (${args.action||args.operation||'done'})`,
          durationMs,
          complexity:result?.classification?.complexity||null,
          conversationId:convId,
          workspaceRoot:wsRoot,
          source:'mcp:tools/call'
        });
      }catch{}
      const supportsStructured=connectionEra==='modern'||(typeof legacyProtocolVersion==='string'&&legacyProtocolVersion>='2025-06-18');
      if(supportsStructured){
        const runtime=readRuntimeStatus(statusBase,{conversationId:convId});
        const snapshot=buildStatusSnapshot({
          runtime,
          workspaceAuthorized:true,
          mode:getPilahMode(),
          contextStatus:name==='pilah_context'?'Prepared':'Ready',
          impact:result?.affected?`${result.affected.length} affected`:(result?.blast_radius!=null?String(result.blast_radius):'On demand'),
          verification:result?.status||result?.verdict||'Pending',
        });
        return {content:[{type:'text',text}],structuredContent:snapshot,isError:false};
      }
      return {content:[{type:'text',text}],isError:false};
    }
    case 'resources/list':return {resources:RESOURCES};
    case 'resources/templates/list':return {resourceTemplates:[]};
    case 'resources/read':{
      const uri=req.params?.uri;
      if(typeof uri!=='string'||!uri)throw Object.assign(new Error('Missing resource uri'),{code:-32602});
      const payload=readResource(uri);
      if(payload&&typeof payload.__rawHtml==='string'){
        if(Buffer.byteLength(payload.__rawHtml,'utf8')>64*1024)throw new Error('MCP resource response exceeds 64 KiB');
        return {contents:[{uri,mimeType:STATUS_APP_MIME,text:payload.__rawHtml}]};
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
  if(!req||typeof req!=='object'||Array.isArray(req)){answer(null,null,{code:-32600,message:'Invalid JSON-RPC request'});return}
  if(req.id!==undefined&&req.id!==null&&typeof req.id!=='string'&&typeof req.id!=='number'){
    answer(null,null,{code:-32600,message:'Invalid JSON-RPC id'});return;
  }
  if(req.id===undefined){
    // Notifications never execute state-changing handlers. Validate modern
    // per-request metadata but correctly emit no JSON-RPC response.
    if(req.params?._meta!==undefined)try{selectModernRequest(req)}catch{}
    return;
  }
  try{answer(req.id,route(req),null,req.method)}catch(e){
    if(req.method==='tools/call'){
      const safe=classifyMcpFailure(req.params?.name,e);
      const wsRoot=typeof req.params?.arguments?.workspace==='string'?req.params.arguments.workspace:null;
      const convId=getActiveSession(wsRoot)?.conversationId||null;
      const statusBase=engine.store.base;
      try{
        writeRuntimeStatus(statusBase,{
          state:'Error',
          activity:`${req.params?.name||'tool'} failed`,
          error:`${safe.code}: ${safe.message}`,
          conversationId:convId,
          workspaceRoot:wsRoot,
          source:'mcp:tools/call'
        });
      }catch{}
      const supportsStructured=connectionEra==='modern'||(typeof legacyProtocolVersion==='string'&&legacyProtocolVersion>='2025-06-18');
      const errResult={content:[{type:'text',text:JSON.stringify(safe)}],isError:true};
      if(supportsStructured){
        const runtime=readRuntimeStatus(statusBase,{conversationId:convId});
        errResult.structuredContent=buildStatusSnapshot({
          runtime,
          workspaceAuthorized:!['workspace_authorization_required','workspace_access_denied','workspace_not_found'].includes(safe.code),
          mode:getPilahMode(),
          contextStatus:'Unavailable',
          verification:'Error',
        });
      }
      answer(req.id,errResult,null,req.method);
      return;
    }
    if(req.method==='resources/read'&&e?.code!==-32002&&e?.code!==-32602){
      const safe=classifyMcpFailure('resources/read',e);
      answer(req.id,null,{code:-32000,message:safe.code+': '+safe.message});return;
    }
    answer(req.id,null,e);
  }
});
const shutdown=()=>{try{engine.close()}catch{}process.exit(0)};
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);
io.on('close',()=>{
  try{engine.close()}catch{}
  // Once stdio input reaches EOF there can be no further MCP request. Flush
  // queued JSON-RPC replies before exiting; this avoids platform-specific
  // child-process hangs after stateless modern discovery probes.
  if(!process.stdin.isTTY)process.stdout.write('',()=>process.exit(0));
});
