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
import {getMcpAppHtml} from './mcp-app.mjs';
import {readSkillGuidanceStatus, readRuntimeStatus} from './hook-status.mjs';
import {readHookObservations} from './hook-ledger.mjs';
import {analyzeCacheAndEfficiency} from './efficiency-engine.mjs';
import {discoverSkills} from './skill-catalog.mjs';
import {assessSkillCatalogQuality} from './skill-eval.mjs';
import {inspectInstructionDrift} from './instruction-drift.mjs';
import {scanConversationHistory} from './conversations.mjs';
import {detectToolCallLoop} from './task-audit.mjs';
import {normalizeSystemStatus,normalizeProjectContext,normalizePerformance,normalizeActivityTimeline} from './dashboard-model.mjs';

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
  {uri:'ui://pilah/app.html',name:'PILAH Dashboard App',description:'PILAH dashboard entry point. Workspace and runtime data are available only through separately authorized resources.',mimeType:'text/html;profile=mcp-app'},
  {uri:'pilah://status',name:'PILAH Status',description:'Current PILAH modes and redacted workspace counts; no local paths.',mimeType:'application/json'},
  {uri:'pilah://tokens/session',name:'PILAH Session Diagnostics',description:'Local session event counts only; model token totals require official Antigravity CLI JSON output.',mimeType:'application/json'},
  {uri:'pilah://workspace/summary',name:'PILAH Workspace Summary',description:'Active workspace graph coverage and estimated source inventory; not model token usage.',mimeType:'application/json'},
  {uri:'pilah://side-questions',name:'PILAH Side Questions',description:'Recorded Antigravity side questions (/btw) and exploration notes.',mimeType:'application/json'},
];

function getActiveSession(){
  const bases=[...new Set([engine.store.base,dataDir(),path.join(getHomeDir(),'.config','pilah','data')])];
  const records=[];
  for(const base of bases){
    try{
      const file=path.join(base,'active-session.json'),stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024)continue;
      const data=JSON.parse(fs.readFileSync(file,'utf8'));
      const active=data?.latest;
      if(typeof active?.conversationId!=='string'||!active.conversationId)continue;
      const byWorkspace=data?.byWorkspace&&typeof data.byWorkspace==='object'?data.byWorkspace:{};
      const candidates=[...(Array.isArray(active.workspacePaths)?active.workspacePaths:[]),active.cwd,
        ...Object.entries(byWorkspace).filter(([,v])=>v?.conversationId===active.conversationId).map(([workspace])=>workspace)]
        .filter((value,index,array)=>typeof value==='string'&&value&&array.indexOf(value)===index);
      const workspace=candidates.find(value=>path.isAbsolute(value));
      if(workspace)records.push({conversationId:active.conversationId,workspace,
        modelName:typeof active.modelName==='string'?active.modelName:null,
        updatedAt:active.updatedAt||data.updatedAt||byWorkspace[workspace]?.updatedAt||null});
    }catch{}
  }
  records.sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
  return records[0]||null;
}
function resolveDashboardWorkspace(active){
  if(active?.workspace){
    try{return {root:requireAuthorizedWorkspace(active.workspace),source:'active_session'};}
    catch{}
  }
  // The database is durable workspace history. A missing/stale session heartbeat
  // must not hide indexed records that already belong to an authorized project.
  const candidates=engine.store.all(
    'SELECT w.canonical_path FROM workspaces w LEFT JOIN revisions r ON r.id=w.current_revision_id ORDER BY COALESCE(r.created_at,w.created_at) DESC LIMIT 100'
  );
  for(const row of candidates){
    try{return {root:requireAuthorizedWorkspace(row.canonical_path),source:'database_history'};}
    catch{}
  }
  return null;
}

function readDashboardGuidance(){
  const bases=[...new Set([engine.store.base,dataDir(),path.join(getHomeDir(),'.config','pilah','data')])];
  const rows=bases.map(base=>readSkillGuidanceStatus(base)).filter(Boolean);
  rows.sort((a,b)=>Date.parse(b.updated_at||0)-Date.parse(a.updated_at||0));
  return rows[0]||null;
}

function dashboardSnapshot(){
  const active=getActiveSession();
  const selectedWorkspace=resolveDashboardWorkspace(active);
  const mode=getPilahMode();
  const guidance=readDashboardGuidance();
  const snapshot={
    generated_at:new Date().toISOString(),
    version:server.version,
    database:{
      schema_version:Number(engine.store.get("SELECT value FROM meta WHERE key='schema_version'")?.value)||0,
      sqlite_user_version:Number(engine.store.get('PRAGMA user_version')?.user_version)||0
    },
    mode,
    compact_mode:getCompactMode(),
    auto_trust:getAutoTrustMode(),
    authorized_workspace_count:loadAllowlist().length,
    antigravity_workspace_count:loadAntigravityWorkspaces().length,
    session:{status:active?'observed':'not_observed',last_seen:active?.updatedAt||null,
      last_hook_event:active?.lastHookEvent||null,invocation_num:Number.isSafeInteger(active?.invocationNum)?active.invocationNum:null,
      initial_num_steps:Number.isSafeInteger(active?.initialNumSteps)?active.initialNumSteps:null},
    hook_activity:readHookObservations(engine.store.base,{conversationId:active?.conversationId||null,limit:30}),
    skill_guidance:guidance?{status:guidance.status,skills:guidance.skills,updated_at:guidance.updated_at}:{status:'unknown'},
    workspace:null,
    graph:{nodes:[],edges:[],counts:{files:0,nodes:0,relations:0,tests:0},status:'unavailable'},
    tasks:[],
    activity:[],
    evidence:{runs:0,passed:0,failed:0,blocked:0,inconclusive:0,stale:0},
    taskReviews:[],
    acceptancePlansCount:0,
    recovery:{incidents:0,hypotheses:0},
    skills:[],
    limitations:[
      'Static source relationships are not runtime call traces.',
      'MAY_TEST and derived edges are candidates, not verified test coverage.',
      'Skill usage is caller-attested and does not prove every task step.',
      'Token and payload estimates are not provider billing or proven savings.'
    ]
  };
  if(!selectedWorkspace?.root)return snapshot;
  try{
    const root=selectedWorkspace.root;
    // The dashboard is a read-only projection. Do not create a workspace row
    // merely because its UI was opened; indexing/registration belongs to an
    // explicit PILAH context operation.
    const registered=engine.store.get('SELECT id FROM workspaces WHERE canonical_path=?',root);
    if(!registered){
      snapshot.workspace={name:path.basename(root),revision:null,indexed:false,
        source:selectedWorkspace.source,registered:false};
      snapshot.graph.status='empty';
      // Hook observations are independent of workspace indexing. Keep them visible
      // even before the first explicit pilah_context inspection registers the project.
      return snapshot;
    }
    const wsId=registered.id;
    const revision=engine.store.latest(wsId);
    const counts={
      files:engine.store.get('SELECT COUNT(*) AS n FROM files WHERE workspace_id=?',wsId)?.n||0,
      nodes:engine.store.get('SELECT COUNT(*) AS n FROM nodes WHERE workspace_id=?',wsId)?.n||0,
      relations:engine.store.get('SELECT COUNT(*) AS n FROM edges WHERE workspace_id=?',wsId)?.n||0,
      tests:engine.store.get("SELECT COUNT(*) AS n FROM nodes WHERE workspace_id=? AND kind='test'",wsId)?.n||0
    };
    const nodes=engine.store.all('SELECT id,kind,label,file_path,line,basis FROM nodes WHERE workspace_id=? ORDER BY kind,label LIMIT 240',wsId)
      .map(n=>({id:n.id,kind:n.kind,label:n.label,path:n.file_path,line:n.line,basis:n.basis}));
    const ids=new Set(nodes.map(n=>n.id));
    const edges=engine.store.all('SELECT source,target,kind,basis,state FROM edges WHERE workspace_id=? ORDER BY kind,source LIMIT 480',wsId)
      .filter(e=>ids.has(e.source)&&ids.has(e.target))
      .map(e=>({source:e.source,target:e.target,kind:e.kind,basis:e.basis,state:e.state}));
    const tasks=engine.store.all('SELECT id,goal,status,phase,version,updated_at FROM tasks WHERE workspace_id=? ORDER BY updated_at DESC LIMIT 30',wsId);
    const taskActivity=engine.store.all(
      'SELECT task_id,kind,tool_name,target_hash,outcome,created_at FROM task_activity WHERE workspace_id=? ORDER BY created_at DESC LIMIT 30',wsId
    );
    const workNodes=[],workEdges=[];
    const taskIds=tasks.map(task=>task.id);
    const checkpoints=taskIds.length?engine.store.all(
      'SELECT task_id,sequence,source_revision,decisions_json,next_action,progress_log_json,created_at FROM task_checkpoints WHERE task_id IN ('+taskIds.map(()=>'?').join(',')+') ORDER BY sequence DESC LIMIT 160',
      ...taskIds
    ):[];
    const latestProgress=new Map();
    const latestCheckpoints=new Map();
    for(const cp of checkpoints){
      let progressLog=null;
      if(cp.progress_log_json){
        try{const p=JSON.parse(cp.progress_log_json);if(p&&typeof p==='object')progressLog={done_so_far:p.done_so_far||'',still_broken:p.still_broken||'',next_step:p.next_step||''};}catch{}
      }
      if(!latestProgress.has(cp.task_id)&&progressLog)latestProgress.set(cp.task_id,progressLog);
      if(!latestCheckpoints.has(cp.task_id)){
        let decisions=[];
        if(cp.decisions_json){try{const d=JSON.parse(cp.decisions_json);if(Array.isArray(d))decisions=d;}catch{}}
        latestCheckpoints.set(cp.task_id,{
          sequence:cp.sequence,
          source_revision:cp.source_revision||null,
          decisions,
          next_action:cp.next_action||null,
          progress_log:progressLog
        });
      }
    }
    for(const task of tasks){
      task.progress_log=latestProgress.get(task.id)||null;
      task.latest_checkpoint=latestCheckpoints.get(task.id)||null;
    }
    let taskReviews=[],acceptancePlansCount=0;
    try{
      taskReviews=engine.store.all(
        'SELECT id,task_id,plan_id,verdict,conversation_linked,source_revision,created_at FROM task_reviews WHERE workspace_id=? ORDER BY created_at DESC LIMIT 30',wsId
      );
      acceptancePlansCount=engine.store.get('SELECT COUNT(*) AS n FROM task_acceptance_plans WHERE workspace_id=?',wsId)?.n||0;
    }catch{}
    const contextFiles=taskIds.length?engine.store.all(
      'SELECT task_id,checkpoint_sequence,file_path,role FROM task_context_files WHERE task_id IN ('+taskIds.map(()=>'?').join(',')+') ORDER BY checkpoint_sequence DESC LIMIT 200',
      ...taskIds
    ):[];
    for(const task of tasks){
      const taskId='task:'+task.id;
      workNodes.push({id:taskId,kind:'task',label:task.goal.slice(0,90),status:task.status,phase:task.phase});
    }
    for(const cp of checkpoints){
      const taskId='task:'+cp.task_id,cpId='checkpoint:'+cp.task_id+':'+cp.sequence;
      workNodes.push({id:cpId,kind:'checkpoint',label:'Checkpoint '+cp.sequence,revision:cp.source_revision,created_at:cp.created_at});
      workEdges.push({source:taskId,target:cpId,kind:'HAS_CHECKPOINT',basis:'recorded',state:'observed'});
    }
    for(const file of contextFiles){
      const cpId='checkpoint:'+file.task_id+':'+file.checkpoint_sequence;
      const fileId='taskfile:'+file.task_id+':'+file.checkpoint_sequence+':'+file.file_path;
      if(!checkpoints.some(cp=>cp.task_id===file.task_id&&cp.sequence===file.checkpoint_sequence))continue;
      workNodes.push({id:fileId,kind:'file',label:file.file_path,path:file.file_path,role:file.role});
      workEdges.push({source:cpId,target:fileId,kind:'CAPTURED_FILE',basis:'recorded',state:'observed'});
    }
    const incidents=engine.store.all('SELECT id,title,state,related_paths_json,created_at FROM incidents WHERE workspace_id=? ORDER BY created_at DESC LIMIT 25',wsId);
    for(const incident of incidents){
      const incidentId='incident:'+incident.id;
      workNodes.push({id:incidentId,kind:'incident',label:incident.title.slice(0,90),status:incident.state,created_at:incident.created_at});
      let related=[];try{related=JSON.parse(incident.related_paths_json||'[]')}catch{}
      for(const rel of Array.isArray(related)?related.slice(0,20):[]){
        if(typeof rel!=='string')continue;
        const fileId='incidentfile:'+incident.id+':'+rel;
        workNodes.push({id:fileId,kind:'file',label:rel,path:rel});
        workEdges.push({source:incidentId,target:fileId,kind:'RELATES_TO',basis:'recorded',state:'observed'});
      }
    }
    const hypotheses=engine.store.all('SELECT id,incident_id,description,status,parent_hypothesis_id,created_at FROM hypotheses WHERE workspace_id=? ORDER BY created_at DESC LIMIT 40',wsId);
    for(const hypothesis of hypotheses){
      const hypothesisId='hypothesis:'+hypothesis.id;
      workNodes.push({id:hypothesisId,kind:'hypothesis',label:hypothesis.description.slice(0,90),status:hypothesis.status,created_at:hypothesis.created_at});
      if(hypothesis.incident_id&&incidents.some(x=>x.id===hypothesis.incident_id))
        workEdges.push({source:hypothesisId,target:'incident:'+hypothesis.incident_id,kind:'INVESTIGATES',basis:'recorded',state:'observed'});
      if(hypothesis.parent_hypothesis_id&&hypotheses.some(x=>x.id===hypothesis.parent_hypothesis_id))
        workEdges.push({source:hypothesisId,target:'hypothesis:'+hypothesis.parent_hypothesis_id,kind:'CHILD_HYPOTHESIS',basis:'recorded',state:'observed'});
    }
    const skillRows=engine.store.all('SELECT skill_name,source,usage_count,last_used_at FROM skill_usage WHERE workspace_id=? ORDER BY last_used_at DESC LIMIT 30',wsId);
    const activity=engine.store.all('SELECT tool_name,action,raw_scope_tokens,response_tokens,tokens_saved,created_at,scan_duration_ms,scan_read_files,scan_reused_files FROM telemetry WHERE workspace_id=? ORDER BY created_at DESC LIMIT 30',wsId);
    const runs=engine.store.all('SELECT verdict,COUNT(*) AS n FROM runs WHERE workspace_id=? GROUP BY verdict',wsId);
    const recovery={
      incidents:engine.store.get('SELECT COUNT(*) AS n FROM incidents WHERE workspace_id=?',wsId)?.n||0,
      hypotheses:engine.store.get('SELECT COUNT(*) AS n FROM hypotheses WHERE workspace_id=?',wsId)?.n||0
    };
    const evidence={runs:0,passed:0,failed:0,blocked:0,inconclusive:0,stale:0};
    for(const row of runs){evidence.runs+=row.n;if(Object.hasOwn(evidence,row.verdict))evidence[row.verdict]=row.n}
    snapshot.workspace={name:path.basename(root),revision:revision?.id||null,indexed:counts.files>0,source:selectedWorkspace.source,registered:true};
    snapshot.graph={nodes,edges,counts,status:counts.nodes?'available':'empty'};
    snapshot.tasks=tasks;
    snapshot.taskActivity=taskActivity;
    snapshot.taskReviews=taskReviews;
    snapshot.acceptancePlansCount=acceptancePlansCount;
    snapshot.workGraph={nodes:workNodes.slice(0,240),edges:workEdges.slice(0,480),counts:{nodes:workNodes.length,relations:workEdges.length},status:workNodes.length?'available':'empty'};
    snapshot.skills=skillRows;
    snapshot.activity=activity;
    snapshot.evidence=evidence;
    snapshot.recovery=recovery;

    let skillsDiscovery=null,skillsEval=null,instructionDrift=null;
    try{
      skillsDiscovery=discoverSkills({workspace:root});
      skillsEval=assessSkillCatalogQuality(skillsDiscovery.skills);
    }catch{}
    try{
      instructionDrift=inspectInstructionDrift(root);
    }catch{}
    snapshot.skillsCatalog={
      discovered:skillsDiscovery?.skills||[],
      quality:skillsEval||null
    };
    snapshot.instructionDrift=instructionDrift;

    let recentConversations=[];
    try{
      const history=scanConversationHistory({dataDirPath:engine.store.base,limit:8,onlyLatest:false});
      recentConversations=history.recent_conversations||[];
    }catch{}
    snapshot.conversations=recentConversations;
    snapshot.active_conversation_id=active?.conversationId||null;

    const totalReads=activity.reduce((n,x)=>n+(x.scan_read_files||0),0);
    const totalReused=activity.reduce((n,x)=>n+(x.scan_reused_files||0),0);
    const repeatedReads=Math.max(0,totalReads-totalReused);

    const activeModel=active?.modelName||recentConversations.find(c=>c.active)?.model||null;
    const loopEvents=taskActivity.slice().reverse().map(a=>({tool:a.tool_name,args:{kind:a.kind,target_hash:a.target_hash},status:a.outcome}));
    const loopGuard=loopEvents.length?detectToolCallLoop(loopEvents):null;

    snapshot.efficiency=analyzeCacheAndEfficiency({
      repeatedReads,
      mcpCalls:activity.length,
      workerCount:0,
      skillsLoaded:skillRows.length,
      verificationPassed:evidence.runs>0?(evidence.passed===evidence.runs):null,
      model:activeModel,
      loopGuard
    });
  }catch(err){
    const authErr=/not authorized|Protected workspace|denied/i.test(String(err?.message||''));
    snapshot.workspace={status:authErr?'not_authorized':'snapshot_error'};
    snapshot.graph.status=authErr?'not_authorized':'snapshot_error';
  }

  const baseDir=dataDir();
  snapshot.runtime=readRuntimeStatus(baseDir)||{state:'Enabled',activity:'Idle'};
  snapshot.mcpDiagnostics={
    server_name:server.name,
    version:server.version,
    tools_count:4,
    lazy_tools:['pilah_context','pilah_impact','pilah_verify','pilah_evidence'],
    schema_bytes:Buffer.byteLength(JSON.stringify(getListedTools()),'utf8'),
    zero_dependencies:true,
    protocol_version:MODERN_PROTOCOL,
    supported_protocols:SUPPORTED_PROTOCOLS
  };
  snapshot.normalized={
    system:normalizeSystemStatus(snapshot),
    context:normalizeProjectContext(snapshot),
    performance:normalizePerformance(snapshot),
    timelineCount:normalizeActivityTimeline(snapshot).length
  };

  return snapshot;
}

function readResource(uri){
  if(uri==='ui://pilah/app.html')return {type:'html',html:getMcpAppHtml(dashboardSnapshot())};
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
      const tools=getListedTools().map(t=>{
        if(t.name==='pilah_context'){
          return {...t,_meta:{
            ui:{resourceUri:'ui://pilah/app.html'},
            'com.google.antigravity/ui':{entrypoints:[{type:'global',title:'PILAH Dashboard'},{type:'aux_pane',title:'PILAH Dashboard'}]}
          }};
        }
        return t;
      });
      return {tools};
    }
    case 'tools/call':{
      const {name,arguments:args={}}=req.params||{};validateArgs(name,args);
      let result;
      const wsRoot=typeof args.workspace==='string'?args.workspace:null;
      try{
        if(name==='pilah_context')writeRuntimeStatus(baseDir,{state:'Preparing Context',activity:'Gathering codebase context: '+(args.action||'inspect'),workspaceRoot:wsRoot});
        else if(name==='pilah_impact')writeRuntimeStatus(baseDir,{state:'Analyzing',activity:'Analyzing blast radius & cross-file impact',workspaceRoot:wsRoot});
        else if(name==='pilah_verify')writeRuntimeStatus(baseDir,{state:'Verifying',activity:'Verifying evidence & criteria: '+(args.operation||'verify'),workspaceRoot:wsRoot});
        else if(name==='pilah_evidence')writeRuntimeStatus(baseDir,{state:'Executing',activity:'Updating task evidence: '+(args.operation||'task'),workspaceRoot:wsRoot});
      }catch{}
      switch(name){
        case 'pilah_context':result=engine.context(args);break;
        case 'pilah_impact':result=engine.impact(args);break;
        case 'pilah_verify':result=engine.verify(args);break;
        case 'pilah_evidence':result=engine.evidence(args);break;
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
      if(payload?.type==='html')return {contents:[{uri,mimeType:'text/html;profile=mcp-app',text:payload.html}]};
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
    if(req.method==='tools/call'){answer(req.id,{content:[{type:'text',text:JSON.stringify(classifyMcpFailure(req.params?.name,e))}],isError:true},null,req.method);return}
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
