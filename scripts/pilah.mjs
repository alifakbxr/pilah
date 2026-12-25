#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {Engine} from '../src/engine.mjs';
import {exportRedacted} from '../src/redacted-export.mjs';
import {sqliteApiName} from '../src/sqlite-compat.mjs';
import {nodeVersionManagerAdvisory} from '../src/node-runtime.mjs';
import pkg from '../package.json' with {type:'json'};
import {
  allowlistPath,settingsPath,getPilahMode,setPilahMode,getCompactMode,setCompactMode,
  getAutoFilterMode,setAutoFilterMode,
  getAutoTrustMode,setAutoTrustMode,getArtifactAutoSnapshotMode,setArtifactAutoSnapshotMode,loadAllowlist,loadAntigravityWorkspaces,
  authorizeWorkspace,revokeWorkspace,dataDir,getHomeDir,requireAuthorizedWorkspace,isProtectedRoot,localAntigravityRpcUrl
} from '../src/security.mjs';
import {readOfficialAgyUsageFile} from '../src/tokens.mjs';
import {scanConversationHistory,attachReportSize,formatConversationReport} from '../src/conversations.mjs';
import {assessContextHealth} from '../src/context-health.mjs';
import {checkHost} from './host-check.mjs';
import {readHookObservations} from '../src/hook-ledger.mjs';
import {readRuntimeStatus, listRuntimeSessions} from '../src/hook-status.mjs';
import {filterToolOutput, readRawOutputForRecovery, maskToolOutputHistory} from '../src/output-filter.mjs';
import {compressContextText} from '../src/context-compressor.mjs';
import {distillCodeSlice} from '../src/context-slices.mjs';
import {assessTaskIntegrity} from '../src/integrity-verifier.mjs';
import {captureLiveAgyUsage, recordQuotaSnapshot, summarizeQuotaByAccountAndGroup, compareTaskQuotaSnapshots} from '../src/quota-telemetry.mjs';
import {buildWorkspaceBrief} from '../src/cli-brief.mjs';

// Treat active session metadata as untrusted local input: no symlinks,
// oversized data or non-object payloads. This may describe a *different*
// workspace and is never a substitute for workspace authorization.
function readActiveSession(base){
  try{
    const file=path.join(base,'active-session.json');
    const st=fs.lstatSync(file);
    if(!st.isFile()||st.isSymbolicLink()||st.size>128*1024)return null;
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    return data&&typeof data==='object'&&!Array.isArray(data)?data.latest||null:null;
  }catch{return null}
}
const [cmd,...argv]=process.argv.slice(2);
function print(obj){process.stdout.write(JSON.stringify(obj,null,2)+'\n')}
if(!cmd||['help','--help','-h'].includes(cmd)){
  console.log(`PILAH CLI - Project Intelligence, Logic, Analysis & Handoffs\n
Commands:\n  doctor [--public]          inspect runtime, workspace trust and mode (redacted sharing option)
  status [--json] [--conversation ID] show current runtime state (session-isolated when --conversation is set)
  activity [--limit 20] [--conversation ID] show recent runtime sessions and event ledger
  trace [--limit 20] [--conversation ID] alias for activity
  hooks [--limit 15]         show live hook pipeline summary and recent metadata-only events
  filter [--kind auto|git_status|git_diff|git_log|test_output|build_log|search_output|file_listing|package_meta|json_output|generic] [--command cmd] [--tee] [--raw id] [--compress] [--level light|standard|dense] [--mask-history] [--max-lines 80] [--json] compress verbose stdin/file tool output, prose instructions, or JSON turn histories while preserving errors/code
  integrity <workspace> <task_id> [--complexity low|medium|high] run 4-layer deterministic & behavioral task integrity assessment
  host-check                 explicitly validate CLI and plugin listing; NOT live IDE acceptance
  brief <workspace> [--changed a,b] [--query "..."] [--task <id>] [--conversation <id>] [--diagnostic] single-call CLI-first sync, impact, context, and task integrity brief
  mode [always-on|on-demand|status] get or set active PILAH mode (default: on-demand)
  toggle                     switch between always-on and on-demand
  compact [on|off|toggle|status] get, set, or toggle PILAH Compact mode
  autofilter [on|off|toggle|status] opt-in PreToolUse auto-compression for noisy test/git commands (default: off)
  autotrust [antigravity-trust|active-only|project-markers|off] get or set Antigravity workspace auto-trust policy
  allow <absolute-workspace> authorize one project manually
  revoke <absolute-workspace> revoke one project
  inspect <workspace>        index project & show code graph coverage
  export-redacted            print privacy-safe aggregate SQLite diagnostics (no workspace paths or text)
  tokens [--json] [--limit 10] [--conversation ID] [--include-subagents] [--usage-file output.json] read all Antigravity conversation usage locally
  quota [snapshot|report|compare] [--live] [--task-id id] [--phase before|after|point] [--ai-credits n] [--confidence official_cli|manual_user_reported|unavailable] [--account-label name] [--tier free|pro|ultra] [--model id] [--effort level] [--weekly pct] [--5h pct] [--accepted-tasks n] local-first quota telemetry
  context-health --conversation ID [--milestone-complete] read-only milestone advice (no recurring hook)
  skeleton [--distill] <workspace> <file...> strip comments via lexer (and distill long bodies with --distill)
  context <workspace> <query> query symbols and feature relations
  impact <workspace> [paths...] analyze impact & calculate tokens affected
  plan <workspace> [criterion ...] suggest native checks
  assess <workspace> <criterion_id> <relative-report-file> <test-name|*> validate test report
  verify-handoff <workspace> [--artifact <file>] [--worker <name>] [--allow-stale] verify subagent/teamwork test evidence
  evidence <workspace>       list verified evidence and regression history
  side-questions [workspace] [--conv <id>] [--parent <id>] list recorded Antigravity side questions (/btw)
  artifacts [list|diff|show|snapshot] [file] [--conv <id>] [--v1 N] [--v2 M] version & diff brain artifacts
  artifact-autosnapshot [status|on|off]  explicit opt-in for retaining full brain Markdown on edit events
  privacy status <workspace> inspect local workspace-scoped SQLite retention
  privacy purge <workspace> --confirm-purge  delete only stored rows for that trusted workspace
  refresh [serverName]       hot-reload PILAH MCP server via Antigravity Language Server RPC
  status [--json]            get current PILAH runtime state and activity
  statusline                 render CLI statusline indicator for agy integration
  stats                      view install metrics, clone traffic & unique users from GitHub
  mcp                        start PILAH stdio server via src/mcp.mjs`);process.exit(0);
}
try{
  if(cmd==='export-redacted'){
    if(argv.length)throw Error('Usage: pilah export-redacted');
    print(exportRedacted());
  }
  else if(cmd==='status'){
    const convIdx=argv.indexOf('--conversation');
    const conversationId=convIdx>=0?argv[convIdx+1]:null;
    const runtime=readRuntimeStatus(dataDir(),{conversationId});
    if(argv.includes('--json')){
      print(runtime||{state:'Unknown',activity:'No observed runtime activity',duration_ms:null,updated_at:null});
    }else{
      const r=runtime||{state:'Unknown',activity:'No observed runtime activity'};
      process.stdout.write(`PILAH Runtime Status: ${r.state}${r.activity?' ('+r.activity+')':''}\nUpdated: ${r.updated_at||'N/A'}\n`);
    }
  }
  else if(cmd==='activity'||cmd==='trace'){
    const limitIdx=argv.indexOf('--limit');
    const limit=limitIdx>=0?Math.max(1,Math.min(100,Number(argv[limitIdx+1])||20)):20;
    const convIdx=argv.indexOf('--conversation');
    const conversationId=convIdx>=0?argv[convIdx+1]:null;
    const base=dataDir();
    print({
      mode:getPilahMode(),
      current:readRuntimeStatus(base,{conversationId})||{state:'Unknown',activity:'No observed runtime activity'},
      sessions:listRuntimeSessions(base,{limit:10}),
      events:readHookObservations(base,{conversationId,limit})
    });
  }
  else if(cmd==='statusline'){
    let cliInput = {};
    try {
      if (!process.stdin.isTTY) {
        const raw = fs.readFileSync(0, 'utf8').trim();
        if (raw) cliInput = JSON.parse(raw);
      }
    } catch {}
    const convId = cliInput.conversation_id || cliInput.conversationId || null;
    const runtime = readRuntimeStatus(dataDir(), { conversationId: convId }) || { state: 'Unknown', activity: 'No observed runtime activity' };
    const termWidth = Number.isInteger(cliInput.terminal_width) ? cliInput.terminal_width : 100;
    const state = runtime.state || 'Unknown';
    const activity = runtime.activity ? ` · ${runtime.activity}` : '';
    const dur = runtime.duration_ms != null ? ` (${runtime.duration_ms}ms)` : '';
    let out;
    if (termWidth < 60) {
      out = `[PILAH] ${state}`;
    } else if (termWidth < 100 && activity.length > 30) {
      out = `[PILAH] ⚡ ${state}${activity.slice(0, 30)}…${dur}`;
    } else {
      const icon = state === 'Idle' || state === 'Enabled' || state === 'Completed' || state === 'Waiting' ? '🟢' : state === 'Error' || state === 'Degraded' ? '🔴' : state === 'Unknown' || state === 'Disabled' ? '⚪' : '⚡';
      out = `[PILAH] ${icon} ${state}${activity}${dur}`;
    }
    process.stdout.write(out + '\n');
  }
  else if(cmd==='autofilter'){
    const sub=argv[0]||'status';
    if(sub==='status'){
      print({auto_filter:getAutoFilterMode(),compact:getCompactMode(),active:getAutoFilterMode()&&getCompactMode(),note:'Opt-in PreToolUse compression for noisy single commands (git status/diff, npm test, node --test, pytest, go test, cargo test) when compact mode is also on.'});
    }else{
      const next=setAutoFilterMode(sub);
      print({auto_filter:next,compact:getCompactMode(),active:next&&getCompactMode(),settings_path:settingsPath()});
    }
  }
  else if(cmd==='filter'){
    let kind='auto',command='',maxLines=80,maxChars=6000,asJson=false,filePath=null,rawId=null,useTee=false,compress=false,level='standard',maskHistory=false;
    for(let i=0;i<argv.length;i++){
      if(argv[i]==='--kind'&&argv[i+1])kind=argv[++i];
      else if(argv[i].startsWith('--kind='))kind=argv[i].slice(7);
      else if(argv[i]==='--command'&&argv[i+1])command=argv[++i];
      else if(argv[i].startsWith('--command='))command=argv[i].slice(10);
      else if(argv[i]==='--raw'&&argv[i+1])rawId=argv[++i];
      else if(argv[i].startsWith('--raw='))rawId=argv[i].slice(6);
      else if(argv[i]==='--tee')useTee=true;
      else if(argv[i]==='--compress')compress=true;
      else if(argv[i]==='--mask-history')maskHistory=true;
      else if(argv[i]==='--level'&&argv[i+1])level=argv[++i];
      else if(argv[i].startsWith('--level='))level=argv[i].slice(8);
      else if(argv[i]==='--max-lines'&&argv[i+1])maxLines=Number(argv[++i]);
      else if(argv[i].startsWith('--max-lines='))maxLines=Number(argv[i].slice(12));
      else if(argv[i]==='--max-chars'&&argv[i+1])maxChars=Number(argv[++i]);
      else if(argv[i].startsWith('--max-chars='))maxChars=Number(argv[i].slice(12));
      else if(argv[i]==='--json')asJson=true;
      else if(!argv[i].startsWith('-')&&!filePath)filePath=argv[i];
    }
    if(rawId){
      const rawOut=readRawOutputForRecovery(rawId,{teeDir:path.join(dataDir(),'raw_output')});
      process.stdout.write(rawOut+(rawOut.endsWith('\n')?'':'\n'));
    }else if(maskHistory){
      const raw=filePath?fs.readFileSync(filePath,'utf8'):fs.readFileSync(0,'utf8');
      const turns=JSON.parse(raw);
      const masked=maskToolOutputHistory(turns);
      print(masked);
    }else if(compress){
      const raw=filePath?fs.readFileSync(filePath,'utf8'):fs.readFileSync(0,'utf8');
      const compressed=compressContextText(raw,{level,maxChars});
      if(asJson)print(compressed);
      else process.stdout.write(compressed.output+'\n');
    }else{
      const raw=filePath?fs.readFileSync(filePath,'utf8'):fs.readFileSync(0,'utf8');
      const teeDir=useTee?path.join(dataDir(),'raw_output'):null;
      const filtered=filterToolOutput(raw,{kind,command,maxLines,maxChars,teeDir});
      if(asJson)print(filtered);
      else process.stdout.write(filtered.output+'\n');
    }
  }
  else if(cmd==='integrity'){
    let complexity='medium';
    const pos=[];
    for(let i=0;i<argv.length;i++){
      if(argv[i]==='--complexity'&&argv[i+1])complexity=argv[++i];
      else if(argv[i].startsWith('--complexity='))complexity=argv[i].slice(13);
      else if(!argv[i].startsWith('-'))pos.push(argv[i]);
    }
    const [ws,taskId]=pos;
    if(!ws||!taskId)throw new Error('Usage: pilah integrity <workspace> <task_id> [--complexity low|medium|high]');
    const engine=new Engine();
    try{
      const synced=engine.sync(ws,{verifyIntegrity:true});
      print(assessTaskIntegrity(engine.store,synced.wsId,{taskId,currentRevision:synced.revision,complexity}));
    }finally{engine.close();}
  }
  else if(cmd==='hooks'){
    const limitIdx=argv.indexOf('--limit');
    const limit=limitIdx>=0?Math.max(1,Math.min(50,Number(argv[limitIdx+1])||15)):15;
    const base=dataDir();
    const events=readHookObservations(base,{limit});
    const counts={SessionStart:0,PreInvocation:0,PreToolUse:0,PostToolUse:0,PostInvocation:0};
    for(const e of events)if(Object.hasOwn(counts,e.event))counts[e.event]++;
    const desc={
      SessionStart:'Injected Always-On policy & initialized session',
      PreInvocation:'Refreshed turn heartbeat',
      PreToolUse:'Recorded pre-command test baseline',
      PostToolUse:'Logged metadata-only tool activity & test correlation',
      PostInvocation:'Completed turn heartbeat'
    };
    print({
      mode:getPilahMode(),
      stage_counts:counts,
      recent_events:events.map(e=>({timestamp:e.timestamp,event:e.event,tool:e.tool_name||null,outcome:e.outcome,process:desc[e.event]||'Observed lifecycle event'}))
    });
  }
  else if(cmd==='host-check'){
    if(argv.length)throw Error('Usage: pilah host-check');
    const result=checkHost();print(result);
    if(result.status==='blocked'||result.status==='partial')process.exitCode=2;
    else if(result.status==='failed')process.exitCode=1;
  }
  else if(cmd==='doctor'){
    if(argv.length>1||(argv[0]!==undefined&&argv[0]!=='--public'))throw Error('Usage: doctor [--public]');
    const shared=argv[0]==='--public';
    const allowed=loadAllowlist().filter(ws=>!isProtectedRoot(ws));
    const ide=loadAntigravityWorkspaces();
    print({public_redacted:shared,
      name:'pilah',
      title:'PILAH',
      version:pkg.version,
      node:process.versions.node,
      node_requirement:'>=22.13.0',
      sqlite:'node:sqlite',
      sqlite_api:sqliteApiName,
      sqlite_version:process.versions.sqlite||null,
      ...(shared?{}:{node_binary:process.execPath,...nodeVersionManagerAdvisory(process.execPath)}),
      mode:getPilahMode(),
      compact_mode:getCompactMode()?'enabled':'disabled',
      auto_filter:getAutoFilterMode()?'enabled':'disabled',
      ...(getAutoFilterMode()?{}:{auto_filter_advisory:'Layer B command compression is inactive. Run "pilah autofilter on" to compress noisy test/git outputs (70-83% reduction).'}),
      artifact_auto_snapshot:getArtifactAutoSnapshotMode()?'enabled':'disabled',
      auto_trust:getAutoTrustMode(),
      ...(shared?{allowed_workspace_count:allowed.length,antigravity_workspace_count:ide.length}:{settings:settingsPath(),data_dir:dataDir(),allowlist:allowlistPath(),allowed_workspaces:allowed,antigravity_workspaces:ide}),
      ignored_protected_grants:loadAllowlist().filter(isProtectedRoot).length,
      host_validation:{status:'not_checked',next_step:'Run node scripts/pilah.mjs host-check for an explicit native CLI preflight.'},
      session_usage:{status:'not_collected',reason:'Doctor does not read internal conversation transcripts.'},
      network:'no outbound requests',
      shell_execution:'disabled',
    });
  }
  else if(cmd==='mode'){
    const target=argv[0];
    if(!target||target==='status'){print({mode:getPilahMode()});}
    else {print({mode:setPilahMode(target)});}
  }
  else if(cmd==='toggle'){
    const current=getPilahMode();
    const next=current==='always-on'?'on-demand':'always-on';
    print({previous:current,mode:setPilahMode(next)});
  }
  else if(cmd==='compact'){
    const target=argv[0];
    if(!target||target==='status'){print({compact:getCompactMode()?'enabled':'disabled'});}
    else if(target==='toggle'){print({compact:setCompactMode('toggle')?'enabled':'disabled'});}
    else {print({compact:setCompactMode(target)?'enabled':'disabled'});}
  }
  else if(cmd==='artifact-autosnapshot'){
    const setting=argv[0]||'status';
    if(setting==='status')print({artifact_auto_snapshot:getArtifactAutoSnapshotMode()?'enabled':'disabled',note:'Automatic full-content brain Markdown retention is opt-in; default off.'});
    else print({artifact_auto_snapshot:setArtifactAutoSnapshotMode(setting)?'enabled':'disabled',note:'Stored snapshots are private local content; existing history is not deleted when disabled.'});
  }
  else if(cmd==='autotrust'){
    const target=argv[0];
    if(!target||target==='status'){print({auto_trust:getAutoTrustMode()});}
    else {print({auto_trust:setAutoTrustMode(target)});}
  }
  else if(cmd==='privacy'){
    const [action,workspace,flag]=argv;
    if(!['status','purge'].includes(action)||!workspace)throw Error('Usage: privacy status <trusted-workspace> | privacy purge <trusted-workspace> --confirm-purge');
    if(action==='status'&&flag!==undefined)throw Error('Unexpected privacy argument');
    if(action==='purge'&&flag!=='--confirm-purge')throw Error('Explicit --confirm-purge is required to erase workspace-scoped records');
    const root=requireAuthorizedWorkspace(workspace),e=new Engine();
    try{
      print(action==='status'?e.store.workspaceDataCounts(root):e.store.purgeWorkspaceData(root,{confirmed:true}));
    }finally{e.close()}
  }
  else if(cmd==='allow'){print({authorized:authorizeWorkspace(argv[0])})}
  else if(cmd==='revoke'){print({remaining:revokeWorkspace(argv[0])})}
  else if(cmd==='refresh'){
    const addr=process.env.ANTIGRAVITY_LS_ADDRESS;
    const csrf=process.env.ANTIGRAVITY_CSRF_TOKEN;
    const serverName=(argv[0]&&/^[A-Za-z0-9_-]{1,64}$/.test(argv[0]))?argv[0]:'pilah_pilah';
    if(!addr||!csrf){
      print({status:'skipped',serverName,reason:'ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN not set'});
    }else{
      const url=localAntigravityRpcUrl(addr);
      const res=await fetch(url,{
        method:'POST',
        headers:{'Content-Type':'application/json','x-codeium-csrf-token':csrf},
        body:JSON.stringify({serverName}),
        signal:AbortSignal.timeout(5000),
      });
      const body=await res.text();
      if(!res.ok) throw new Error(`RefreshMcpServers failed (${res.status}); inspect Antigravity local diagnostics`);
      let parsed=null;try{parsed=body?JSON.parse(body):{}}catch{parsed=body}
      print({status:'refreshed',serverName,response:parsed});
    }
  }
  else if(cmd==='stats'){
    const {execFileSync}=await import('node:child_process');
    try{
      const repoName=process.env.PILAH_REPO||'alifakbxr/pilah';
      const clonesRaw=execFileSync('gh',['api',`/repos/${repoName}/traffic/clones`],{encoding:'utf8',timeout:6000});
      const viewsRaw=execFileSync('gh',['api',`/repos/${repoName}/traffic/views`],{encoding:'utf8',timeout:6000});
      const repoRaw=execFileSync('gh',['api',`/repos/${repoName}`],{encoding:'utf8',timeout:6000});
      const clones=JSON.parse(clonesRaw);
      const views=JSON.parse(viewsRaw);
      const repo=JSON.parse(repoRaw);
      print({
        repository:repoName,
        install_metrics:{
          total_clones_last_14d: clones.count||0,
          unique_installers_last_14d: clones.uniques||0,
          active_clone_days: (clones.clones||[]).filter(c=>c.count>0),
        },
        traffic_metrics:{
          total_views_last_14d: views.count||0,
          unique_visitors_last_14d: views.uniques||0,
        },
        community:{
          stars: repo.stargazers_count||0,
          forks: repo.forks_count||0,
          watchers: repo.subscribers_count||0,
        }
      });
    }catch(err){
      print({error:'Failed to fetch GitHub traffic stats',details:err.message});
    }
  }
  else if(cmd==='quota'){
    const sub=argv[0]||'report';
    if(sub==='report'){
      print(summarizeQuotaByAccountAndGroup(dataDir()));
    }else if(sub==='compare'){
      const taskId=argv[1];
      if(!taskId)throw new Error('Usage: pilah quota compare <task_id>');
      print(compareTaskQuotaSnapshots(dataDir(),taskId));
    }else if(sub==='snapshot'){
      const live=argv.includes('--live');
      const val=flag=>{
        for(let i=1;i<argv.length;i++){
          if(argv[i]===flag&&argv[i+1]!==undefined)return argv[i+1];
          if(argv[i].startsWith(flag+'='))return argv[i].slice(flag.length+1);
        }
        return null;
      };
      const accountLabel=val('--account-label')||'default';
      const planTier=val('--tier')||'unknown';
      const model=val('--model');
      const effort=val('--effort');
      const acceptedTasks=Number(val('--accepted-tasks')||0);
      const taskId=val('--task-id');
      const phase=val('--phase')||'point';
      const aiCreditsRaw=val('--ai-credits');
      const aiCreditsRemaining=aiCreditsRaw!==null?Number(aiCreditsRaw):null;
      const measurementConfidence=val('--confidence');
      if(aiCreditsRemaining!==null&&!Number.isFinite(aiCreditsRemaining)){
        throw new Error('--ai-credits must be a finite number');
      }
      if(!['before','after','point'].includes(phase)){
        throw new Error('--phase must be before, after, or point');
      }
      if(live){
        const groups=captureLiveAgyUsage();
        const saved=groups.map(g=>recordQuotaSnapshot(dataDir(),{
          accountLabel,planTier,model,effort,acceptedTasks,taskId,phase,
          measurementConfidence:'official_cli',
          modelGroup:g.group,
          weeklyRemainingPct:g.weekly_remaining_pct,
          fiveHourRemainingPct:g.five_hour_remaining_pct,
          aiCreditsRemaining:g.ai_credits_remaining??aiCreditsRemaining,
          source:'agy_usage_json'
        }));
        print({status:'recorded',groups:saved});
      }else{
        const w=val('--weekly'),f=val('--5h');
        const saved=recordQuotaSnapshot(dataDir(),{
          accountLabel,planTier,model,effort,acceptedTasks,taskId,phase,
          measurementConfidence:measurementConfidence||undefined,
          weeklyRemainingPct:w!==null?Number(w):null,
          fiveHourRemainingPct:f!==null?Number(f):null,
          aiCreditsRemaining,
          source:'manual'
        });
        print({status:'recorded',snapshot:saved});
      }
    }else{
      throw new Error('Usage: pilah quota [snapshot|report|compare] ...');
    }
  }
  else if(cmd==='context-health'){
    let conversationId=null,milestoneComplete=false;
    for(let i=0;i<argv.length;i++){
      const arg=argv[i];
      if(arg==='--conversation')conversationId=argv[++i];
      else if(arg.startsWith('--conversation='))conversationId=arg.slice(15);
      else if(arg==='--milestone-complete')milestoneComplete=true;
      else throw new Error('Invalid context-health argument. Use --conversation ID [--milestone-complete]');
    }
    if(!conversationId||!/^[a-zA-Z0-9._-]{4,128}$/.test(conversationId))throw new Error('Provide an explicit valid --conversation ID');
    const report=scanConversationHistory({dataDirPath:dataDir(),conversationId,limit:1,includeSubagents:true});
    const entry=report.recent_conversations.find(x=>x.conversation_id===conversationId);
    print(entry?assessContextHealth({steps:entry.steps,complete:entry.complete,milestoneComplete}):
      {status:'insufficient_evidence',automatic_compaction:false,active_context_tokens:null,measured_token_savings:null,
       recommendation:'No complete local transcript found for the explicit conversation ID.'});
  }
  else if(cmd==='tokens'){
    let format='text',limit=10,conversationId=null,includeSubagents=false;
    const usageFiles=[];
    for(let i=0;i<argv.length;i++){
      const item=argv[i];
      if(item==='--json'){format='json';}
      else if(item==='--include-subagents'){includeSubagents=true;}
      else if(item==='--current'){limit=1;}
      else if(item==='--limit'){
        const n=Number(argv[++i]);
        if(!Number.isInteger(n)||n<1||n>30)throw new Error('--limit must be a number from 1 to 30');
        limit=n;
      }else if(item.startsWith('--limit=')){
        const n=Number(item.slice(8));
        if(!Number.isInteger(n)||n<1||n>30)throw new Error('--limit must be a number from 1 to 30');
        limit=n;
      }else if(item==='--conversation'){conversationId=argv[++i];}
      else if(item.startsWith('--conversation=')){conversationId=item.slice(15);}
      else if(item==='--usage-file'){usageFiles.push(argv[++i]);}
      else if(item.startsWith('--usage-file=')){usageFiles.push(item.slice(13));}
      else if(item.startsWith('--'))throw new Error('Unknown tokens option: '+item);
      else if(item!=='.'&&!path.isAbsolute(item))throw new Error('Unexpected tokens argument: '+item);
      // Positional workspace retained for backwards compatibility; global history is intentional.
    }
    if(conversationId&&!/^[a-zA-Z0-9._-]{4,128}$/.test(conversationId))throw new Error('Invalid conversation ID');
    const officialRuns=usageFiles.map(file=>readOfficialAgyUsageFile(file));
    const report=scanConversationHistory({dataDirPath:dataDir(),limit,conversationId,includeSubagents,officialRuns});
    attachReportSize(report,{format});
    if(format==='json')print(report);
    else process.stdout.write(formatConversationReport(report)+'\n');
  }
  else if(cmd==='mcp'){await import('../src/mcp.mjs')}
  else {
    const engine=new Engine();let result;
    try{
      if(cmd==='inspect'){result=engine.context({workspace:argv[0]});}
      else if(cmd==='brief'){
        let workspace=null,query='',taskId=null,conversationId=null,diagnostic=false;
        const changed=[];
        for(let i=0;i<argv.length;i++){
          const a=argv[i];
          if(a==='--changed'&&argv[i+1]!==undefined){changed.push(...argv[++i].split(',').map(x=>x.trim()).filter(Boolean));}
          else if(a.startsWith('--changed=')){changed.push(...a.slice(10).split(',').map(x=>x.trim()).filter(Boolean));}
          else if(a==='--query'&&argv[i+1]!==undefined){query=argv[++i];}
          else if(a.startsWith('--query=')){query=a.slice(8);}
          else if(a==='--task'&&argv[i+1]!==undefined){taskId=argv[++i];}
          else if(a.startsWith('--task=')){taskId=a.slice(7);}
          else if(a==='--conversation'&&argv[i+1]!==undefined){conversationId=argv[++i];}
          else if(a.startsWith('--conversation=')){conversationId=a.slice(15);}
          else if(a==='--diagnostic'){diagnostic=true;}
          else if(a.startsWith('--')){throw new Error('Unknown brief option: '+a);}
          else if(!workspace){workspace=a;}
          else {throw new Error('Unexpected brief argument: '+a);}
        }
        if(!workspace)throw new Error('Usage: pilah brief <workspace> [--changed a,b] [--query "..."] [--task <id>] [--conversation <id>] [--diagnostic]');
        result=buildWorkspaceBrief(engine,workspace,{changed,query,taskId,diagnostic,baseDir:dataDir(),conversationId});
      }

      else if(cmd==='skeleton'){
        const distillFlag=argv.includes('--distill');
        const pos=argv.filter(a=>a!=='--distill');
        const workspace=pos[0];
        const files=pos.slice(1);
        result=engine.context({workspace,action:'skeleton',files});
        if(distillFlag&&Array.isArray(result.files)){
          result.files=result.files.map(item=>item.skeleton?{...item,distilled:distillCodeSlice(item.skeleton,{maxLines:40})}:item);
        }
      }
      else if(cmd==='context')result=engine.context({workspace:argv[0],action:'query',query:argv.slice(1).join(' ')});
      else if(cmd==='impact')result=engine.impact({workspace:argv[0],changed:argv.slice(1)});
      else if(cmd==='plan')result=engine.verify({workspace:argv[0],operation:'plan',criteria:argv.slice(1)});
      else if(cmd==='assess')result=engine.verify({workspace:argv[0],operation:'assess',criteria:[{id:argv[1],artifact:argv[2],test_name:argv[3]}]});
      else if(cmd==='verify-handoff'||cmd==='verify_handoff'){
        let ws=null;let artifact=null;let workerName=null;let allowStale=false;
        for(let i=0;i<argv.length;i++){
          if(argv[i]==='--artifact'&&argv[i+1]){artifact=argv[++i];}
          else if(argv[i].startsWith('--artifact=')){artifact=argv[i].slice(11);}
          else if(argv[i]==='--worker'&&argv[i+1]){workerName=argv[++i];}
          else if(argv[i].startsWith('--worker=')){workerName=argv[i].slice(9);}
          else if(argv[i]==='--allow-stale'){allowStale=true;}
          else if(!ws&&!argv[i].startsWith('-')){ws=argv[i];}
        }
        result=engine.verify({
          workspace:ws||process.cwd(),
          operation:'verify_handoff',
          artifact,
          worker_name:workerName,
          allow_stale:allowStale
        });
      }
      else if(cmd==='evidence')result=engine.evidence({workspace:argv[0]});
      else if(cmd==='side-questions'||cmd==='side_questions'){
        let ws=null;let convId=null;let parentId=null;
        for(let i=0;i<argv.length;i++){
          if(argv[i]==='--conv'&&argv[i+1]){convId=argv[++i];}
          else if(argv[i].startsWith('--conv=')){convId=argv[i].slice(7);}
          else if(argv[i]==='--parent'&&argv[i+1]){parentId=argv[++i];}
          else if(argv[i].startsWith('--parent=')){parentId=argv[i].slice(9);}
          else if(!ws&&!argv[i].startsWith('-')){ws=argv[i];}
        }
        const root=requireAuthorizedWorkspace(ws||process.cwd());
        const wsId=engine.store.register(root);
        const items=engine.store.listSideQuestions({workspaceId:wsId,conversationId:convId,parentConversationId:parentId});
        result={count:items.length,side_questions:items};
      }
      else if(cmd==='artifacts'){
        const sub=argv[0]||'list';
        let artifactName=null;
        let convId=null;
        let workspaceArg=null;
        let v1=null;
        let v2=null;
        const subIsCmd=['list','diff','show','snapshot'].includes(sub);
        const action=subIsCmd?sub:'list';
        const restArgs=subIsCmd?argv.slice(1):argv;
        for(let i=0;i<restArgs.length;i++){
          if(restArgs[i]==='--workspace'&&restArgs[i+1]){workspaceArg=restArgs[++i];}
          else if(restArgs[i].startsWith('--workspace=')){workspaceArg=restArgs[i].slice(12);}
          else if(restArgs[i]==='--conv'&&restArgs[i+1]){convId=restArgs[++i];}
          else if(restArgs[i].startsWith('--conv=')){convId=restArgs[i].slice(7);}
          else if(restArgs[i]==='--v1'&&restArgs[i+1]){v1=Number(restArgs[++i]);}
          else if(restArgs[i].startsWith('--v1=')){v1=Number(restArgs[i].slice(5));}
          else if(restArgs[i]==='--v2'&&restArgs[i+1]){v2=Number(restArgs[++i]);}
          else if(restArgs[i].startsWith('--v2=')){v2=Number(restArgs[i].slice(5));}
          else if(!artifactName&&!restArgs[i].startsWith('-')){artifactName=restArgs[i];}
        }
        const active=readActiveSession(engine.store.base);
        if(!convId)convId=active?.conversationId||process.env.ANTIGRAVITY_CONVERSATION_ID||'default';
        const activeWorkspace=Array.isArray(active?.workspacePaths)?active.workspacePaths[0]:null;
        const root=requireAuthorizedWorkspace(workspaceArg||activeWorkspace||process.cwd());
        const wsId=engine.store.register(root);
        if(action==='list'){
          const items=engine.store.listArtifactVersions({workspaceId:wsId,conversationId:convId,artifactName});
          result={conversation_id:convId,artifact_name:artifactName||null,count:items.length,versions:items};
        }else if(action==='diff'){
          if(!artifactName)throw new Error('artifact name required for diff (e.g. pilah artifacts diff walkthrough.md)');
          const diffRes=engine.store.getArtifactDiff({workspaceId:wsId,conversationId:convId,artifactName,v1,v2});
          result={conversation_id:convId,...(diffRes||{artifact_name:artifactName,v1,v2,diff:''})};
        }else if(action==='show'){
          if(!artifactName)throw new Error('artifact name required for show');
          const row=engine.store.getArtifactVersion({workspaceId:wsId,conversationId:convId,artifactName,versionNumber:v1||v2});
          result=row||{status:'not_found'};
        }else if(action==='snapshot'){
          if(!artifactName)throw new Error('artifact name or path required for snapshot');
          const targetPath=path.isAbsolute(artifactName)?artifactName:path.join(getHomeDir(),'.gemini/antigravity/brain',convId,artifactName);
          result=engine.evidence({workspace:root,operation:'snapshot_artifact',conversation_id:convId,artifact_path:targetPath});
        }
      }
      else throw new Error('Unknown command '+cmd);
    }finally{engine.close();}
    print(result);
  }
}catch(e){process.stderr.write('PILAH: '+String(e.message||e)+'\n');process.exitCode=1}
