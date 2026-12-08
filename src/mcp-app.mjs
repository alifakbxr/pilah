/**
 * PILAH MCP App dashboard.
 * Self-contained, zero-dependency UI. Data is a bounded, redacted snapshot
 * supplied by the MCP server for the currently authorized workspace.
 */
import {readFileSync} from 'node:fs';

const VERSION=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;

export function getMcpAppHtml(snapshot=null){
  const safeData=JSON.stringify(snapshot||{}).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<title>PILAH Dashboard</title>
<style>
:root{color-scheme:light dark;--bg:#f7f8fa;--panel:#fff;--panel2:#f1f3f5;--line:#e3e6eb;--ink:#17191d;--muted:#68707c;--accent:#315fce;--green:#16835d;--amber:#a66b12;--red:#c23e43;--shadow:0 1px 2px #1111;font:13px/1.5 var(--agy-font-sans,var(--font-sans,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif))}
@media(prefers-color-scheme:dark){:root{--bg:#111318;--panel:#191c23;--panel2:#20242c;--line:#303540;--ink:#edf0f5;--muted:#9ba3b1;--accent:#8caeff;--green:#5ac49a;--amber:#e5b65c;--red:#f17b80;--shadow:none}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink)}button,input,select{font:inherit}button{color:inherit}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.shell{min-height:100vh;display:grid;grid-template-columns:218px minmax(0,1fr)}
aside{border-right:1px solid var(--line);padding:20px 12px;background:var(--panel);display:flex;flex-direction:column;gap:24px}
.brand{display:flex;align-items:center;gap:9px;padding:0 10px;font-weight:750;letter-spacing:.04em;font-size:15px}.mark{width:24px;height:24px;border-radius:7px;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:12px}
.version{font-size:10px;color:var(--muted);font-weight:500;letter-spacing:0}
.nav{display:grid;gap:3px}.nav button{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:7px;color:var(--muted);cursor:pointer;display:flex;align-items:center;gap:10px}.nav button:hover{background:var(--panel2);color:var(--ink)}.nav button[aria-current=page]{background:var(--panel2);color:var(--ink);font-weight:650}.nav .glyph{width:17px;text-align:center;font-size:14px}
.side-foot{margin-top:auto;padding:12px 10px;border-top:1px solid var(--line);color:var(--muted);font-size:11px}
main{min-width:0;padding:28px clamp(18px,4vw,52px) 48px;max-width:1600px;width:100%;margin:0 auto}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:26px}.eyebrow{text-transform:uppercase;letter-spacing:.11em;color:var(--muted);font-size:10px;font-weight:700}.top h1{font-size:25px;letter-spacing:-.04em;margin:3px 0 4px}.sub{color:var(--muted);font-size:12px}.runtime{display:flex;align-items:center;gap:8px;border:1px solid var(--line);background:var(--panel);padding:7px 10px;border-radius:8px;white-space:nowrap;font-size:11px}.dot{width:7px;height:7px;border-radius:50%;background:var(--muted)}.dot.ok{background:var(--green)}
.view{display:none}.view.active{display:block}.section-head{display:flex;align-items:end;justify-content:space-between;gap:12px;margin:25px 0 12px}.section-head h2{font-size:15px;margin:0;letter-spacing:-.02em}.section-head p{color:var(--muted);font-size:11px;margin:2px 0 0}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.stat{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px;min-width:0}.stat label{color:var(--muted);font-size:11px}.stat strong{display:block;font-size:23px;letter-spacing:-.04em;margin-top:4px;font-weight:680}.stat small{display:block;color:var(--muted);font-size:10px;margin-top:2px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px;min-width:0}.split{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(260px,.75fr);gap:12px}.kv{display:grid;grid-template-columns:140px 1fr;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)}.kv:last-child{border:0}.kv span:first-child{color:var(--muted)}.muted{color:var(--muted)}.mono{font-family:ui-monospace,SFMono-Regular,monospace;font-size:11px;overflow-wrap:anywhere}
.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:11px}th{text-align:left;color:var(--muted);font-weight:600;padding:8px;border-bottom:1px solid var(--line);white-space:nowrap}td{padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top}tr:last-child td{border:0}
.tag{display:inline-flex;border:1px solid var(--line);border-radius:5px;padding:2px 6px;color:var(--muted);font-size:10px;white-space:nowrap}.tag.good{color:var(--green);border-color:color-mix(in srgb,var(--green) 35%,var(--line))}.tag.warn{color:var(--amber)}.refresh{cursor:pointer;background:var(--panel);color:var(--ink);font:inherit}.refresh:hover{border-color:var(--accent)}
.toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.toolbar select,.toolbar input{border:1px solid var(--line);background:var(--panel);border-radius:7px;padding:7px 9px;color:var(--ink)}.toolbar input{min-width:180px}
.pipeline{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:10px}.pipe-step{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;min-width:0}.pipe-step.fired{border-color:color-mix(in srgb,var(--green) 45%,var(--line))}.pipe-step strong{display:block;font-size:11px}.pipe-step small{display:block;color:var(--muted);font-size:10px;margin-top:3px}.pipe-count{float:right;font-size:10px;color:var(--green);font-weight:700}.filter-pills{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.pill{border:1px solid var(--line);background:var(--panel);color:var(--muted);border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer}.pill[aria-pressed=true]{background:var(--accent);color:#fff;border-color:var(--accent)}
.graph-layout{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:12px}.graph-stage{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow-x:hidden;overflow-y:auto;min-height:470px;max-height:540px}.graph-stage svg{width:100%;display:block}.edge{stroke:var(--muted);stroke-opacity:.32;stroke-width:1.1}.edge.derived{stroke-dasharray:4 4;stroke:var(--amber);stroke-opacity:.75}.node{cursor:pointer}.node circle{stroke-width:1.5;fill:var(--panel)}.node text{font-size:10px;fill:var(--ink);pointer-events:none}.node.selected circle{stroke:var(--accent);stroke-width:3}.node circle.file{stroke:var(--accent)}.node circle.symbol{stroke:#8c65c7}.node circle.feature{stroke:var(--green)}.node circle.test,.node circle.checkpoint{stroke:var(--amber)}.node circle.task{stroke:var(--green)}.node circle.incident{stroke:var(--red)}.node circle.hypothesis{stroke:#8c65c7}
.detail{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px}.detail h3{font-size:13px;margin:0 0 10px}.legend{display:flex;gap:12px;flex-wrap:wrap;color:var(--muted);font-size:10px;margin-top:10px}.legend i{display:inline-block;width:8px;height:8px;border:1px solid currentColor;border-radius:50%;margin-right:4px}
.cap-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cap{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:13px}.cap-top{display:flex;justify-content:space-between;gap:8px}.cap strong{font-size:12px}.cap p{font-size:11px;color:var(--muted);margin:5px 0}.cap small{font-size:10px;color:var(--muted)}
.empty{padding:32px 16px;text-align:center;color:var(--muted);font-size:12px}.empty strong{display:block;color:var(--ink);font-size:13px;margin-bottom:4px}
.notice{border-left:2px solid var(--amber);padding:9px 12px;background:var(--panel2);border-radius:0 7px 7px 0;color:var(--muted);font-size:11px;margin-top:12px}
ul.clean{padding-left:18px;color:var(--muted);font-size:11px}ul.clean li{margin:6px 0}
@media(max-width:900px){.shell{grid-template-columns:1fr}aside{border-right:0;border-bottom:1px solid var(--line);padding:12px;gap:10px}.brand{padding:0 6px}.nav{display:flex;overflow-x:auto;padding-bottom:2px}.nav button{white-space:nowrap}.side-foot{display:none}main{padding:20px 14px 36px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pipeline{grid-template-columns:repeat(2,minmax(0,1fr))}.split,.graph-layout{grid-template-columns:1fr}.detail{min-height:130px}}
@media(max-width:520px){.top{display:block}.runtime{display:inline-flex;margin-top:12px}.cap-list{grid-template-columns:1fr}.stats{gap:7px}.stat{padding:11px}.stat strong{font-size:20px}.kv{grid-template-columns:110px 1fr}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
</style>
</head>
<body>
<div class="shell">
<aside>
  <div class="brand"><span class="mark">P</span><span>PILAH <span class="version">v${VERSION}</span></span></div>
  <nav class="nav" aria-label="Dashboard sections">
    <button data-view="overview" aria-current="page"><span class="glyph">⌂</span>Overview</button>
    <button data-view="graph"><span class="glyph">⌘</span>Memory Graph</button>
    <button data-view="capabilities"><span class="glyph">◈</span>Capabilities</button>
    <button data-view="activity"><span class="glyph">↗</span>Activity</button>
    <button data-view="verification"><span class="glyph">✓</span>Verification</button>
    <button data-view="tasks"><span class="glyph">▤</span>Tasks & Recovery</button>
    <button data-view="privacy"><span class="glyph">⌑</span>Privacy & Limits</button>
  </nav>
  <div class="side-foot">Local-first · Read-only dashboard<br>Antigravity remains in control</div>
</aside>
<main>
<header class="top">
  <div><div class="eyebrow">Engineering intelligence</div><h1 id="page-title">Overview</h1><div class="sub" id="workspace-label">Workspace data is scoped to the authorized active session.</div></div>
  <div class="runtime"><span class="dot" id="runtime-dot"></span><span id="runtime-label">Checking session</span><span class="tag" id="mode-tag">Unknown mode</span><span class="tag" id="freshness-age">Snapshot: now</span><button class="tag refresh" id="auto-refresh-toggle" type="button" aria-pressed="false" aria-label="Toggle 15s auto-refresh">Auto: Off</button><button class="tag refresh" id="refresh-dashboard" type="button" aria-label="Refresh dashboard snapshot">Refresh</button></div>
</header>

<section class="view active" id="view-overview">
  <div class="stats" id="overview-stats"></div>
  <div class="notice" id="data-health" role="status"></div>
  <div class="section-head"><div><h2>Recent hook observations</h2><p>Live status of the 5-stage PILAH hook pipeline and what each event did. Refresh to fetch newer events; metadata-only.</p></div></div>
  <div class="pipeline" id="hook-pipeline"></div>
  <div class="filter-pills" id="hook-filters" role="group" aria-label="Filter hook events">
    <button class="pill" data-hook-filter="all" aria-pressed="true" type="button">All</button>
    <button class="pill" data-hook-filter="SessionStart" aria-pressed="false" type="button">SessionStart</button>
    <button class="pill" data-hook-filter="PreInvocation" aria-pressed="false" type="button">PreInvocation</button>
    <button class="pill" data-hook-filter="Tool" aria-pressed="false" type="button">Tool Hooks</button>
    <button class="pill" data-hook-filter="PostInvocation" aria-pressed="false" type="button">PostInvocation</button>
  </div>
  <div class="panel table-wrap" id="hook-activity"></div>
  <div class="section-head"><div><h2>Workspace snapshot</h2><p>Current indexed source state, not runtime behavior.</p></div></div>
  <div class="split">
    <div class="panel" id="workspace-meta"></div>
    <div class="panel"><h2 style="font-size:13px;margin:0 0 8px">What PILAH observes</h2><div id="observation-meta"></div></div>
  </div>
  <div class="section-head"><div><h2>Recent tool activity</h2><p>Only persisted telemetry events are shown.</p></div><button class="tag" data-go="activity">View activity →</button></div>
  <div class="panel table-wrap" id="recent-activity"></div>
</section>

<section class="view" id="view-graph">
  <div class="section-head" style="margin-top:0"><div><h2>Source memory graph</h2><p>Indexed files, symbols, features and test candidates. Edges retain their source basis.</p></div><div class="toolbar"><select id="graph-source" aria-label="Graph layer"><option value="source">Source graph</option><option value="work">Task memory graph</option></select><select id="graph-kind"><option value="all">All node types</option><option value="file">Files</option><option value="symbol">Symbols</option><option value="feature">Features</option><option value="test">Tests</option><option value="task">Tasks</option><option value="checkpoint">Checkpoints</option><option value="incident">Incidents</option><option value="hypothesis">Hypotheses</option></select><input id="graph-search" placeholder="Filter nodes…" aria-label="Filter graph nodes"></div></div>
  <div class="graph-layout"><div class="graph-stage" id="graph-stage"></div><div class="detail" id="node-detail"><h3>Node details</h3><p class="muted">Select a node to inspect its source metadata and connected relations.</p></div></div>
  <div class="legend" id="graph-legend"><span><i style="color:var(--accent)"></i>File</span><span><i style="color:#8c65c7"></i>Symbol</span><span><i style="color:var(--green)"></i>Feature</span><span><i style="color:var(--amber)"></i>Test</span><span>— Observed relation</span><span style="border-bottom:1px dashed var(--amber)">Derived / heuristic relation</span></div>
  <div class="notice">This graph is a bounded view (up to 240 nodes and 480 relations). Import relationships are static source evidence. Derived and MAY_TEST relations are candidates, not proof of runtime behavior or test coverage.</div>
</section>

<section class="view" id="view-capabilities">
  <div class="section-head" style="margin-top:0"><div><h2>Capability inventory</h2><p>Implemented subsystems and observed usage are reported separately.</p></div></div>
  <div class="cap-list" id="cap-list"></div>
</section>

<section class="view" id="view-activity">
  <div class="section-head" style="margin-top:0"><div><h2>Activity ledger</h2><p>Telemetry is partial by design. Missing events do not mean a feature was unused.</p></div></div>
  <div class="stats" id="activity-stats"></div>
  <div class="panel table-wrap" id="activity-table" style="margin-top:12px"></div>
  <div class="notice">Token columns are local payload estimates recorded by selected code paths. They are not provider-reported tokens, billing, quota usage, or validated savings.</div>
</section>

<section class="view" id="view-verification">
  <div class="section-head" style="margin-top:0"><div><h2>Verification evidence</h2><p>Recorded evidence and run verdicts, scoped to this workspace.</p></div></div>
  <div class="stats" id="verification-stats"></div>
  <div class="section-head"><div><h2>Checker audits</h2><p>Revision-bound structured Checker audit verdicts (Agent Harness P1).</p></div></div>
  <div class="panel table-wrap" id="task-reviews-table"></div>
  <div class="panel" style="margin-top:12px" id="verification-note"></div>
</section>

<section class="view" id="view-tasks">
  <div class="section-head" style="margin-top:0"><div><h2>Tasks & recovery</h2><p>Explicitly persisted task records. No transcript scraping or inferred task links.</p></div></div>
  <div class="panel table-wrap" id="task-table"></div>
  <div class="section-head"><div><h2>Linked task activity</h2><p>Supported tool events from explicitly linked task conversations.</p></div></div>
  <div class="panel table-wrap" id="task-activity-table"></div>
  <div class="notice">Task checkpoints, task-to-file links, incidents and hypotheses are only shown when the underlying records exist. This snapshot does not fabricate graph edges between them.</div>
</section>

<section class="view" id="view-privacy">
  <div class="section-head" style="margin-top:0"><div><h2>Privacy & operating limits</h2><p>Read-only view of configuration and evidence boundaries.</p></div></div>
  <div class="panel" id="privacy-meta"></div>
  <div class="panel" style="margin-top:12px"><h2 style="font-size:13px;margin:0 0 8px">Interpretation rules</h2><ul class="clean" id="limits"></ul></div>
</section>
</main>
</div>
<script>
'use strict';
const DATA=${safeData};
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=value=>Number(value||0).toLocaleString();
const when=value=>{if(!value)return 'Not recorded';const d=new Date(value);return Number.isNaN(d.getTime())?'Not recorded':d.toLocaleString()};
const tag=(label,kind='')=>'<span class="tag '+kind+'">'+esc(label)+'</span>';
const stat=(label,value,note='')=>'<div class="stat"><label>'+esc(label)+'</label><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></div>';
const activity=Array.isArray(DATA.activity)?DATA.activity:[];
const hookActivity=Array.isArray(DATA.hook_activity)?DATA.hook_activity:[];
const graph=DATA.graph||{nodes:[],edges:[],counts:{}};
let nodes=Array.isArray(graph.nodes)?graph.nodes:[];
let edges=Array.isArray(graph.edges)?graph.edges:[];
const setView=id=>{
 document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+id));
 document.querySelectorAll('.nav button[data-view]').forEach(x=>{if(x.dataset.view===id)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});
 const labels={overview:'Overview',graph:'Memory Graph',capabilities:'Capabilities',activity:'Activity',verification:'Verification',tasks:'Tasks & Recovery',privacy:'Privacy & Limits'};
 $('page-title').textContent=labels[id]||'Overview';
};
document.querySelectorAll('.nav button[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.go)));

function renderOverview(){
 const c=graph.counts||{};
 const health=[];
 if(DATA.mode==='on-demand')health.push('PILAH is in on-demand mode: it will not inject its general workflow policy or proactive Skill guidance. MCP tools remain available, but the agent must choose to call them. Use "node scripts/pilah.mjs mode always-on" to enable proactive guidance.');
 if(DATA.session?.status!=='observed')health.push(DATA.workspace?.source==='database_history'
  ? 'Showing saved database records for an authorized workspace. No recent hook heartbeat is available, so live session execution is not confirmed.'
  : 'No PreInvocation or PostInvocation hook has been observed. Confirm the plugin hook is enabled and inspect Antigravity’s loaded hook list.');
 else if(!DATA.workspace?.name)health.push('A session was observed, but no authorized workspace could be resolved. Reopen the project as a trusted workspace.');
 else if(!DATA.workspace?.indexed)health.push('Workspace is connected, but no source index exists yet. Run pilah_context with action "inspect" to build the source graph.');
 if(!activity.length)health.push('No activity telemetry has been recorded yet. It appears only after supported tool operations.');
 if(DATA.skill_guidance?.status==='unknown')health.push('Skill guidance has not reported a PreInvocation result in the shared data store.');
 $('data-health').innerHTML=health.length?'<strong>Data collection status</strong><ul class="clean" style="margin:6px 0 0">'+health.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<strong>Data collection is active.</strong> Workspace and activity sections reflect records observed by PILAH.';
 const hookDesc={
  SessionStart:'Injected Always-On workflow policy & initialized session',
  PreInvocation:'Refreshed session heartbeat & checked Skill routing',
  PreToolUse:'Recorded pre-command baseline (permissions deferred to host)',
  PostToolUse:'Logged metadata-only tool activity & test correlation',
  PostInvocation:'Completed turn heartbeat & updated live session state'
 };
 const stageCounts={SessionStart:0,PreInvocation:0,PreToolUse:0,PostToolUse:0,PostInvocation:0};
 for(const h of hookActivity)if(Object.hasOwn(stageCounts,h.event))stageCounts[h.event]++;
 const pipeStages=[
  ['SessionStart','1. SessionStart','Loads Always-On policy once per chat'],
  ['PreInvocation','2. PreInvocation','Runs every turn: heartbeat & Skill hints'],
  ['PreToolUse','3. PreToolUse','Tracks pre-command test baseline'],
  ['PostToolUse','4. PostToolUse','Logs tool activity & Skill usage'],
  ['PostInvocation','5. PostInvocation','Saves turn heartbeat after reply']
 ];
 $('hook-pipeline').innerHTML=pipeStages.map(([key,title,desc])=>'<div class="pipe-step '+(stageCounts[key]>0?'fired':'')+'"><span class="pipe-count">'+(stageCounts[key]>0?stageCounts[key]+'×':'idle')+'</span><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></div>').join('');
 renderHookTable('all');
 $('overview-stats').innerHTML=[
  stat('Indexed files',num(c.files),'Current workspace index'),
  stat('Graph nodes',num(c.nodes),'Files, symbols, features, tests'),
  stat('Relations',num(c.relations),'Observed and derived edges'),
  stat('Verification runs',num(DATA.evidence?.runs),'Persisted run records')
 ].join('');
 $('workspace-label').textContent=DATA.workspace?.name?DATA.workspace.name+' · '+(DATA.workspace.revision||'Revision not indexed'):'No authorized active workspace';
 $('runtime-label').textContent=DATA.session?.status==='observed'
  ? 'Hook observed'+(DATA.session?.last_hook_event?' · '+DATA.session.last_hook_event:'')
  : DATA.workspace?.source==='database_history'?'Database history loaded':'No hook heartbeat';
 $('runtime-dot').classList.toggle('ok',DATA.session?.status==='observed');
 $('mode-tag').textContent=DATA.mode==='always-on'?'Always-on':DATA.mode==='on-demand'?'On-demand':'Unknown';
 $('workspace-meta').innerHTML=[
  ['Workspace',DATA.workspace?.name||'Unavailable'],
  ['Database schema','v'+(DATA.database?.schema_version??'unknown')],
  ['SQLite user_version',DATA.database?.sqlite_user_version??'unknown'],
  ['Source revision',DATA.workspace?.revision||'Not indexed'],
  ['Index state',DATA.workspace?.indexed?'Indexed':'No index data'],
  ['Workspace source',DATA.workspace?.source==='database_history'?'Saved database history':'Active session'],
  ['Snapshot refreshed',when(DATA.generated_at)],
  ['Session last seen',when(DATA.session?.last_seen)],
  ['Last hook event',DATA.session?.last_hook_event||'Not observed'],
  ['Invocation number',DATA.session?.invocation_num??'Not observed'],
  ['Compact responses',DATA.compact_mode?'Enabled':'Disabled'],
  ['Auto-trust',DATA.auto_trust||'Unknown']
 ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');
 $('observation-meta').innerHTML=[
  ['Skill guidance',DATA.skill_guidance?.status||'Unknown'],
  ['Skills recommended',num(DATA.skill_guidance?.skills?.length)],
  ['Skill usage rows',num(DATA.skills?.length)],
  ['Telemetry events',num(activity.length)]
 ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');
 $('recent-activity').innerHTML=activity.length?table(['Time','Tool','Action','Duration'],activity.slice(0,6).map(x=>[when(x.created_at),x.tool_name,x.action,x.scan_duration_ms==null?'—':x.scan_duration_ms+' ms'])):'<div class="empty"><strong>No telemetry recorded</strong>Telemetry is partial and only begins when supported paths are exercised.</div>';
}
function renderHookTable(filter='all'){
 const hookDesc={
  SessionStart:'Injected Always-On workflow policy & initialized session',
  PreInvocation:'Refreshed session heartbeat & checked Skill routing',
  PreToolUse:'Recorded pre-command baseline (permissions deferred to host)',
  PostToolUse:'Logged metadata-only tool activity & test correlation',
  PostInvocation:'Completed turn heartbeat & updated live session state'
 };
 const rows=hookActivity.filter(x=>filter==='all'||(filter==='Tool'?x.event==='PreToolUse'||x.event==='PostToolUse':x.event===filter))
  .map(x=>[when(x.timestamp),x.event,x.tool_name||'—',x.outcome,hookDesc[x.event]||'Observed lifecycle event']);
 $('hook-activity').innerHTML=rows.length?table(['Time','Hook event','Tool','Outcome','What PILAH did'],rows):'<div class="empty"><strong>No matching hook events</strong>Open or continue a conversation after installing this version. Hook observations are stored locally and do not include prompt or file contents.</div>';
}
function table(headers,rows){
 return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
const capabilities=[
 ['MCP context','Bounded code context, query, planning and source skeletons','pilah_context'],
 ['Impact analysis','Reverse dependency traversal and test candidates','pilah_impact'],
 ['Verification','Acceptance plans and revision-scoped evidence','verification'],
 ['Task continuity','Tasks, checkpoints, handoff and context restore','tasks'],
 ['Source graph','Files, symbols, feature groups and relation basis','graph'],
 ['Skill guidance','Pre-invocation skill recommendations','skill_guidance'],
 ['Skill usage','Caller-attested skill reads; not full task attribution','skills'],
 ['Recovery / RCA','Incidents, hypotheses and model/tool recovery','recovery'],
 ['Context Guardian','Optional planner-linked hook','context_guardian'],
 ['Token diagnostics','Payload estimates and optional CLI usage import','tokens']
];
function capabilityObserved(source){
 if(source==='pilah_context'||source==='pilah_impact')return activity.some(x=>x.tool_name===source);
 if(source==='verification')return activity.some(x=>x.tool_name==='pilah_verify')||Number(DATA.evidence?.runs)>0;
 if(source==='tasks')return (DATA.tasks||[]).length>0;
 if(source==='graph')return Number(DATA.graph?.counts?.nodes)>0;
 if(source==='skill_guidance')return ['recommended','already_shown'].includes(DATA.skill_guidance?.status);
 if(source==='skills')return (DATA.skills||[]).length>0;
 if(source==='recovery')return Number(DATA.recovery?.incidents)>0||Number(DATA.recovery?.hypotheses)>0;
 if(source==='tokens')return activity.some(x=>/token/i.test(String(x.action)));
 return false;
}
function renderCapabilities(){
 $('cap-list').innerHTML=capabilities.map(([name,desc,source])=>{
  const observed=capabilityObserved(source);
  const evidence=source==='context_guardian'?'Configuration not verifiable':observed?'Observed in available records':'No usage evidence in this snapshot';
  const status=source==='context_guardian'?'Not verified':observed?'Observed':'Implemented';
  return '<article class="cap"><div class="cap-top"><strong>'+esc(name)+'</strong>'+tag(status,observed?'good':'')+'</div><p>'+esc(desc)+'</p><small>Usage: '+esc(evidence)+'</small></article>';
 }).join('');
}
let activeGraph='source';
function renderGraph(){
 activeGraph=$('graph-source').value;
 const selectedGraph=activeGraph==='work'?(DATA.workGraph||{nodes:[],edges:[]}):(DATA.graph||{nodes:[],edges:[]});
 nodes=Array.isArray(selectedGraph.nodes)?selectedGraph.nodes:[];
 edges=Array.isArray(selectedGraph.edges)?selectedGraph.edges:[];
 const kind=$('graph-kind').value,query=$('graph-search').value.toLowerCase();
 const filtered=nodes.filter(n=>(kind==='all'||n.kind===kind)&&(!query||String(n.label+' '+n.path).toLowerCase().includes(query))).slice(0,240);
 const legendEl=$('graph-legend');
 if(legendEl){
  legendEl.innerHTML=activeGraph==='work'
   ? '<span><i style="color:var(--green)"></i>Task</span><span><i style="color:var(--amber)"></i>Checkpoint</span><span><i style="color:var(--accent)"></i>File</span><span><i style="color:var(--red)"></i>Incident</span><span><i style="color:#8c65c7"></i>Hypothesis</span><span>— Recorded relation</span>'
   : '<span><i style="color:var(--accent)"></i>File</span><span><i style="color:#8c65c7"></i>Symbol</span><span><i style="color:var(--green)"></i>Feature</span><span><i style="color:var(--amber)"></i>Test</span><span>— Observed relation</span><span style="border-bottom:1px dashed var(--amber)">Derived / heuristic relation</span>';
 }
 const width=1200;
 if(!filtered.length){$('graph-stage').innerHTML='<div class="empty"><strong>No graph nodes to display</strong>Open an authorized workspace and run PILAH context indexing first.</div>';return}
 const lanes=activeGraph==='work'?['task','checkpoint','file','incident','hypothesis']:['file','feature','symbol','test'];
 const positions=new Map();
 const laneCounts=Object.fromEntries(lanes.map(k=>[k,filtered.filter(n=>n.kind===k).length]));
 const maxLane=Math.max(1,...Object.values(laneCounts));
 const height=Math.max(470,maxLane*22+60);
 const laneIndex={};
 for(const n of filtered){
  const lane=lanes.indexOf(n.kind),idx=laneIndex[n.kind]||0;laneIndex[n.kind]=idx+1;
  const count=laneCounts[n.kind]||1;
  positions.set(n.id,{x:100+Math.max(0,lane)*245,y:34+(idx+1)*(height-60)/(count+1)});
 }
 const visibleIds=new Set(filtered.map(n=>n.id));
 const lines=edges.filter(e=>visibleIds.has(e.source)&&visibleIds.has(e.target)).map(e=>{
  const a=positions.get(e.source),b=positions.get(e.target);
  return '<line class="edge '+(e.basis==='derived'?'derived':'')+'" x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'"><title>'+esc(e.kind+' · '+e.basis+' · '+e.state)+'</title></line>';
 }).join('');
 const circles=filtered.map(n=>{
  const p=positions.get(n.id),r=n.kind==='file'?7:5;
  return '<g class="node" data-node="'+esc(n.id)+'" tabindex="0" role="button" aria-label="'+esc(n.kind+' '+n.label)+'"><circle class="'+esc(n.kind)+'" cx="'+p.x+'" cy="'+p.y+'" r="'+r+'"></circle><text x="'+(p.x+12)+'" y="'+(p.y+3)+'">'+esc(String(n.label||n.path||n.id).slice(0,34))+'</text></g>';
 }).join('');
 $('graph-stage').innerHTML='<svg viewBox="0 0 '+width+' '+height+'" style="height:'+height+'px" role="img" aria-label="'+(activeGraph==='work'?'Recorded task memory graph':'Workspace source dependency graph')+'">'+lines+circles+'</svg>';
 $('graph-stage').querySelectorAll('.node').forEach(el=>{
  const select=()=>showNode(el.dataset.node,el);
  el.addEventListener('click',select);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select()}});
 });
}
function showNode(id,el){
 const n=nodes.find(x=>x.id===id);if(!n)return;
 document.querySelectorAll('.node.selected').forEach(x=>x.classList.remove('selected'));el?.classList.add('selected');
 const related=edges.filter(e=>e.source===id||e.target===id);
 $('node-detail').innerHTML='<h3>'+esc(n.label||n.path||n.id)+'</h3>'+
  '<div class="kv"><span>Type</span><strong>'+esc(n.kind)+'</strong></div>'+
  '<div class="kv"><span>Path</span><strong class="mono">'+esc(n.path||'—')+'</strong></div>'+
  '<div class="kv"><span>Basis</span><strong>'+esc(n.basis||'source')+'</strong></div>'+
  '<div class="kv"><span>Line</span><strong>'+esc(n.line??'—')+'</strong></div>'+\n  '<div class="kv"><span>Status / role</span><strong>'+esc(n.status||n.role||n.phase||'—')+'</strong></div>'+
  '<div class="kv"><span>Relations</span><strong>'+num(related.length)+'</strong></div>'+
  '<div style="margin-top:10px">'+related.slice(0,12).map(e=>'<div class="kv"><span>'+esc(e.kind)+'</span><strong>'+esc((e.source===id?'→ ':'← ')+(nodes.find(x=>x.id===(e.source===id?e.target:e.source))?.label||'node')+' · '+e.basis)+'</strong></div>').join('')+'</div>';
}
function renderActivity(){
 const total=activity.length,reads=activity.reduce((n,x)=>n+(x.scan_read_files||0),0),reused=activity.reduce((n,x)=>n+(x.scan_reused_files||0),0);
 $('activity-stats').innerHTML=[stat('Recorded events',num(total),'Last 30 telemetry rows'),stat('Read files',num(reads),'Where scan data exists'),stat('Reused files',num(reused),'Where scan data exists'),stat('Skill usage rows',num(DATA.skills?.length),'Caller-attested records')].join('');
 $('activity-table').innerHTML=activity.length?table(['Timestamp','Tool','Action','Scope estimate','Response estimate','Scan'],activity.map(x=>[when(x.created_at),x.tool_name,x.action,num(x.raw_scope_tokens),num(x.response_tokens),x.scan_duration_ms==null?'—':x.scan_duration_ms+' ms'])):'<div class="empty"><strong>No recorded activity</strong>Usage telemetry is not a complete audit log.</div>';
}
function renderVerification(){
 const e=DATA.evidence||{};
 const reviews=Array.isArray(DATA.taskReviews)?DATA.taskReviews:[];
 $('verification-stats').innerHTML=[
  stat('Runs',num(e.runs),'Persisted verification runs'),
  stat('Passed',num(e.passed),'Recorded verdict'),
  stat('Failed / Blocked',num((e.failed||0)+(e.blocked||0)),'Failed: '+num(e.failed)+' · Blocked: '+num(e.blocked)),
  stat('Inconclusive / Stale',num((e.inconclusive||0)+(e.stale||0)),'Plans bound: '+num(DATA.acceptancePlansCount))
 ].join('');
 $('task-reviews-table').innerHTML=reviews.length?table(['Timestamp','Task','Verdict','Reviewer linked','Revision'],reviews.map(r=>[when(r.created_at),String(r.task_id||'').slice(0,12),r.verdict,r.conversation_linked?'Yes':'No',String(r.source_revision||'').slice(0,12)])):'<div class="empty"><strong>No Checker audits recorded</strong>Audits appear after explicit pilah_evidence(operation="audit") calls.</div>';
 $('verification-note').innerHTML='<strong>Evidence boundary</strong><p class="muted" style="margin-top:6px">A plan is not a test run. Passing status requires explicit native process exit evidence and matching source revision. Static graph mappings are suggestions, not proof of coverage.</p>';
}
function renderTasks(){
 const tasks=Array.isArray(DATA.tasks)?DATA.tasks:[];
 const events=Array.isArray(DATA.taskActivity)?DATA.taskActivity:[];
 $('task-table').innerHTML=tasks.length?table(['Task','Phase','Status','Version','Next step','Updated'],tasks.map(t=>[t.goal,t.phase,t.status,'v'+t.version,t.progress_log?.next_step||'—',when(t.updated_at)])):'<div class="empty"><strong>No persisted tasks</strong>Task memory appears after an explicit task_start or checkpoint operation.</div>';
 $('task-activity-table').innerHTML=events.length?table(['Timestamp','Task','Tool','Activity','Outcome'],events.map(x=>[when(x.created_at),String(x.task_id).slice(0,12),x.tool_name,x.kind,x.outcome])):'<div class="empty"><strong>No linked task activity</strong>Activity appears only after supported tool events in an explicitly linked task conversation.</div>';
}
function renderPrivacy(){
 $('privacy-meta').innerHTML=[
  ['Operational mode',DATA.mode||'Unknown'],
  ['Compact responses',DATA.compact_mode?'Enabled':'Disabled'],
  ['Auto-trust policy',DATA.auto_trust||'Unknown'],
  ['Authorized workspace count',num(DATA.authorized_workspace_count)],
  ['Antigravity workspace count',num(DATA.antigravity_workspace_count)],
  ['Session observation',DATA.session?.status||'Unknown'],
  ['Last invocation observed',when(DATA.session?.last_seen)]
 ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');
 $('limits').innerHTML=(DATA.limitations||[]).map(x=>'<li>'+esc(x)+'</li>').join('');
 $('limits').innerHTML+='<li>The dashboard cannot independently verify whether the host has disabled or unloaded the plugin. No unsupported composer injection is used.</li>';
}
renderOverview();renderCapabilities();renderGraph();renderActivity();renderVerification();renderTasks();renderPrivacy();
const SNAPSHOT_TS=Date.parse((Array.isArray(DATA.hookActivity)&&DATA.hookActivity[0]?.timestamp)||DATA.generated_at||'')||Date.now();
function updateFreshnessAge(){
 const el=$('freshness-age');if(!el)return;
 const sec=Math.max(0,Math.floor((Date.now()-SNAPSHOT_TS)/1000));
 el.textContent=sec<5?'Snapshot: live':sec<60?'Snapshot: '+sec+'s ago':'Snapshot: '+Math.floor(sec/60)+'m ago';
}
updateFreshnessAge();
setInterval(updateFreshnessAge,5000);
function triggerDashboardRefresh(reason){
 if(window.location.protocol==='about:'){
  try{window.parent?.postMessage({jsonrpc:'2.0',method:'notifications/resources/updated',params:{uri:'ui://pilah/app.html',reason,last_event_ts:new Date(SNAPSHOT_TS).toISOString()}},'*')}catch{}
  const h=$('data-health');
  if(h&&reason==='manual')h.innerHTML='<strong>Static snapshot refresh requested.</strong> If your host renders MCP Apps inside a static srcdoc frame, reopen the dashboard panel to fetch a fresh server snapshot.';
  return;
 }
 window.location.reload();
}
$('refresh-dashboard').addEventListener('click',()=>triggerDashboardRefresh('manual'));
let autoTimer=null;
function setAutoRefresh(on){
 const btn=$('auto-refresh-toggle');
 if(btn){btn.setAttribute('aria-pressed',on?'true':'false');btn.textContent=on?'Auto: 15s':'Auto: Off';}
 try{sessionStorage.setItem('pilah_auto_refresh',on?'1':'0');}catch{}
 if(autoTimer){clearInterval(autoTimer);autoTimer=null;}
 if(on)autoTimer=setInterval(()=>{if(!document.hidden)triggerDashboardRefresh('auto_poll');},15000);
}
try{if(sessionStorage.getItem('pilah_auto_refresh')==='1')setAutoRefresh(true);}catch{}
$('auto-refresh-toggle').addEventListener('click',()=>setAutoRefresh($('auto-refresh-toggle').getAttribute('aria-pressed')!=='true'));
$('hook-filters').querySelectorAll('button[data-hook-filter]').forEach(btn=>btn.addEventListener('click',()=>{
 $('hook-filters').querySelectorAll('button[data-hook-filter]').forEach(b=>b.setAttribute('aria-pressed',b===btn?'true':'false'));
 renderHookTable(btn.dataset.hookFilter);
}));
$('graph-kind').addEventListener('change',renderGraph);$('graph-search').addEventListener('input',renderGraph);$('graph-source').addEventListener('change',()=>{ $('graph-kind').value='all'; $('node-detail').innerHTML='<h3>Node details</h3><p class="muted">Select a node to inspect its source metadata and connected relations.</p>'; renderGraph(); });
</script>
</body>
</html>`;
}
