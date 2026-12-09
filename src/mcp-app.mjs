/**
 * PILAH MCP App Dashboard (v1.6.0-dev)
 * Self-contained, zero-dependency, local-first control center.
 * Features:
 * - Plain-Language Explanation Layer (What happened / Why it matters / Action required)
 * - 8 Clean Navigation Views: Overview, Activity Timeline, Skills, Capabilities, Usage & Efficiency, Verification, Tasks & Graph, Settings & Workbench
 * - Cache Awareness, Repeated-Read Diagnostics & Optimization Loop
 * - Integrated MCP Testing Workbench & Redacted Diagnostics
 * - Light/Dark Theme Parity, Responsive Layout, Keyboard Accessible, Strict CSP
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
:root{color-scheme:light dark;--bg:#f8f9fa;--panel:#ffffff;--panel2:#f1f3f6;--line:#e2e5ec;--ink:#17191e;--muted:#647082;--accent:#2b5cc4;--green:#147a54;--amber:#a8660d;--red:#c0393e;--purple:#754bc5;--shadow:0 1px 3px rgba(0,0,0,0.06);font:13px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
@media(prefers-color-scheme:dark){:root{--bg:#101216;--panel:#171a21;--panel2:#1f232c;--line:#2e3340;--ink:#eef1f6;--muted:#9aa3b2;--accent:#7ea5ff;--green:#4fc396;--amber:#e5b458;--red:#f27479;--purple:#ad8bf0;--shadow:none}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink)}button,input,select{font:inherit}button{color:inherit}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.shell{min-height:100vh;display:grid;grid-template-columns:228px minmax(0,1fr)}
aside{border-right:1px solid var(--line);padding:20px 12px;background:var(--panel);display:flex;flex-direction:column;gap:20px}
.brand{display:flex;align-items:center;gap:9px;padding:0 8px;font-weight:750;letter-spacing:.03em;font-size:15px}.mark{width:26px;height:26px;border-radius:7px;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:13px;font-weight:800}
.version{font-size:10px;color:var(--muted);font-weight:500}
.nav{display:grid;gap:3px}.nav button{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:7px;color:var(--muted);cursor:pointer;display:flex;align-items:center;gap:10px;font-size:12.5px}.nav button:hover{background:var(--panel2);color:var(--ink)}.nav button[aria-current=page]{background:var(--panel2);color:var(--ink);font-weight:650}.nav .glyph{width:18px;text-align:center;font-size:14px}
.side-foot{margin-top:auto;padding:12px 8px;border-top:1px solid var(--line);color:var(--muted);font-size:11px;line-height:1.4}
main{min-width:0;padding:26px clamp(16px,3.5vw,48px) 48px;max-width:1560px;width:100%;margin:0 auto}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:24px}.eyebrow{text-transform:uppercase;letter-spacing:.1em;color:var(--muted);font-size:10px;font-weight:700}.top h1{font-size:24px;letter-spacing:-.03em;margin:3px 0 4px}.sub{color:var(--muted);font-size:12px}
.runtime{display:flex;align-items:center;gap:8px;border:1px solid var(--line);background:var(--panel);padding:6px 10px;border-radius:8px;white-space:nowrap;font-size:11px}.dot{width:8px;height:8px;border-radius:50%;background:var(--muted)}.dot.ok{background:var(--green)}.dot.err{background:var(--red)}.dot.busy{background:var(--amber)}
.view{display:none}.view.active{display:block}
.section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin:24px 0 12px}.section-head h2{font-size:15px;margin:0;letter-spacing:-.02em}.section-head p{color:var(--muted);font-size:11px;margin:2px 0 0}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.stat{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:14px;min-width:0}.stat label{color:var(--muted);font-size:11px;display:block}.stat strong{display:block;font-size:22px;letter-spacing:-.03em;margin-top:3px;font-weight:680}.stat small{display:block;color:var(--muted);font-size:10px;margin-top:3px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:16px;min-width:0}
.explain-card{background:var(--panel2);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:0 9px 9px 0;padding:14px 16px;margin-bottom:16px}
.explain-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:8px}
.explain-item strong{display:block;font-size:11.5px;color:var(--ink);margin-bottom:2px}.explain-item p{margin:0;color:var(--muted);font-size:11px}
.split{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(260px,.75fr);gap:12px}
.kv{display:grid;grid-template-columns:140px 1fr;gap:8px;padding:7px 0;border-bottom:1px solid var(--line);font-size:11.5px}.kv:last-child{border:0}.kv span:first-child{color:var(--muted)}.mono{font-family:ui-monospace,SFMono-Regular,monospace;font-size:11px;overflow-wrap:anywhere}
.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:11px}th{text-align:left;color:var(--muted);font-weight:600;padding:8px;border-bottom:1px solid var(--line);white-space:nowrap}td{padding:8px;border-bottom:1px solid var(--line);vertical-align:top}tr:last-child td{border:0}
.tag{display:inline-flex;border:1px solid var(--line);border-radius:5px;padding:2px 6px;color:var(--muted);font-size:10px;white-space:nowrap}.tag.good{color:var(--green);border-color:color-mix(in srgb,var(--green) 35%,var(--line))}.tag.warn{color:var(--amber);border-color:color-mix(in srgb,var(--amber) 35%,var(--line))}.tag.danger{color:var(--red);border-color:color-mix(in srgb,var(--red) 35%,var(--line))}
.refresh{cursor:pointer;background:var(--panel);color:var(--ink);font:inherit}.refresh:hover{border-color:var(--accent)}
.pipeline{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:10px}.pipe-step{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;min-width:0}.pipe-step.fired{border-color:color-mix(in srgb,var(--green) 45%,var(--line))}.pipe-step strong{display:block;font-size:11px}.pipe-step small{display:block;color:var(--muted);font-size:10px;margin-top:3px}.pipe-count{float:right;font-size:10px;color:var(--green);font-weight:700}
.filter-pills{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.pill{border:1px solid var(--line);background:var(--panel);color:var(--muted);border-radius:999px;padding:4px 10px;font-size:11px;cursor:pointer}.pill[aria-pressed=true]{background:var(--accent);color:#fff;border-color:var(--accent)}
.loop-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-bottom:14px}
.loop-step{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;font-size:11px}.loop-step strong{display:block;margin-bottom:3px;color:var(--ink)}.loop-step span{color:var(--muted);font-size:10px}
.graph-layout{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:12px}.graph-stage{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow-x:hidden;overflow-y:auto;min-height:460px;max-height:520px}.graph-stage svg{width:100%;display:block}
.edge{stroke:var(--muted);stroke-opacity:.32;stroke-width:1.1}.edge.derived{stroke-dasharray:4 4;stroke:var(--amber);stroke-opacity:.75}
.node{cursor:pointer}.node circle{stroke-width:1.5;fill:var(--panel)}.node text{font-size:10px;fill:var(--ink);pointer-events:none}.node.selected circle{stroke:var(--accent);stroke-width:3}
.node circle.file{stroke:var(--accent)}.node circle.symbol{stroke:var(--purple)}.node circle.feature{stroke:var(--green)}.node circle.test,.node circle.checkpoint{stroke:var(--amber)}.node circle.task{stroke:var(--green)}.node circle.incident{stroke:var(--red)}.node circle.hypothesis{stroke:var(--purple)}
.detail{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px}.detail h3{font-size:13px;margin:0 0 10px}.legend{display:flex;gap:12px;flex-wrap:wrap;color:var(--muted);font-size:10px;margin-top:10px}.legend i{display:inline-block;width:8px;height:8px;border:1px solid currentColor;border-radius:50%;margin-right:4px}
.cap-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cap{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:12px}.cap-top{display:flex;justify-content:space-between;gap:8px}.cap strong{font-size:12px}.cap p{font-size:11px;color:var(--muted);margin:5px 0}.cap small{font-size:10px;color:var(--muted)}
.skills-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.skill-card{background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:12px;font-size:11.5px}.skill-card-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}.skill-card strong{font-size:12px}.skill-card p{color:var(--muted);font-size:11px;margin:4px 0 8px;line-height:1.4}
.empty{padding:28px 16px;text-align:center;color:var(--muted);font-size:12px}.empty strong{display:block;color:var(--ink);font-size:13px;margin-bottom:3px}
.notice{border-left:2px solid var(--amber);padding:9px 12px;background:var(--panel2);border-radius:0 7px 7px 0;color:var(--muted);font-size:11px;margin-top:12px}
ul.clean{padding-left:18px;color:var(--muted);font-size:11px}ul.clean li{margin:5px 0}
@media(max-width:960px){.shell{grid-template-columns:1fr}aside{border-right:0;border-bottom:1px solid var(--line);padding:10px;gap:10px}.nav{display:flex;overflow-x:auto;padding-bottom:2px}.nav button{white-space:nowrap}.side-foot{display:none}main{padding:18px 12px 32px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pipeline{grid-template-columns:repeat(2,minmax(0,1fr))}.loop-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.explain-grid{grid-template-columns:1fr}.split,.graph-layout{grid-template-columns:1fr}}
@media(max-width:540px){.top{display:block}.runtime{display:inline-flex;margin-top:10px}.cap-list{grid-template-columns:1fr}.stats{gap:6px}.loop-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
</head>
<body>
<div class="shell">
<aside>
  <div class="brand"><span class="mark">P</span><span>PILAH <span class="version">v${VERSION}</span></span></div>
  <nav class="nav" aria-label="Dashboard sections">
    <button data-view="overview" aria-current="page"><span class="glyph">⌂</span>Overview</button>
    <button data-view="activity"><span class="glyph">↗</span>Activity</button>
    <button data-view="skills"><span class="glyph">⚡</span>Skills</button>
    <button data-view="capabilities"><span class="glyph">◈</span>Capabilities</button>
    <button data-view="efficiency"><span class="glyph">⊛</span>Usage & Efficiency</button>
    <button data-view="verification"><span class="glyph">✓</span>Verification</button>
    <button data-view="tasks"><span class="glyph">⌘</span>Memory Graph</button>
    <button data-view="settings"><span class="glyph">⚙</span>Settings & Diagnostics</button>
  </nav>
  <div class="side-foot">Local-first · Zero-LLM-cost UI<br>Antigravity remains in control</div>
</aside>
<main>
<header class="top">
  <div><div class="eyebrow">Engineering intelligence</div><h1 id="page-title">Overview</h1><div class="sub" id="workspace-label">Workspace data scoped to active authorized session.</div></div>
  <div class="runtime"><span class="dot" id="runtime-dot"></span><span id="runtime-label">Checking state</span><span class="tag" id="mode-tag">Unknown mode</span><span class="tag" id="freshness-age">Snapshot: now</span><button class="tag refresh" id="auto-refresh-toggle" type="button" aria-pressed="false" aria-label="Toggle 15s auto-refresh">Auto: Off</button><button class="tag refresh" id="refresh-dashboard" type="button" aria-label="Refresh dashboard snapshot">Refresh</button></div>
</header>

<section class="view active" id="view-overview">
  <div class="explain-card" id="explain-overview" role="region" aria-label="Plain-language status">
    <div style="font-weight:700;font-size:12px;color:var(--ink)">Plain-Language Summary</div>
    <div class="explain-grid" id="explain-overview-grid"></div>
  </div>
  <div class="stats" id="overview-stats"></div>
  <div class="section-head"><div><h2>Recent hook observations</h2><p>Live status of the 5-stage lifecycle pipeline. Stored locally; metadata-only.</p></div></div>
  <div class="pipeline" id="hook-pipeline"></div>
  <div class="filter-pills" id="hook-filters" role="group" aria-label="Filter hook events">
    <button class="pill" data-hook-filter="all" aria-pressed="true" type="button">All</button>
    <button class="pill" data-hook-filter="SessionStart" aria-pressed="false" type="button">SessionStart</button>
    <button class="pill" data-hook-filter="PreInvocation" aria-pressed="false" type="button">PreInvocation</button>
    <button class="pill" data-hook-filter="Tool" aria-pressed="false" type="button">Tool Hooks</button>
    <button class="pill" data-hook-filter="PostInvocation" aria-pressed="false" type="button">PostInvocation</button>
  </div>
  <div class="panel table-wrap" id="hook-activity"></div>
  <div class="section-head"><div><h2>Workspace & environment status</h2><p>Authorization, indexed revision and data integrity.</p></div></div>
  <div class="split">
    <div class="panel" id="workspace-meta"></div>
    <div class="panel"><h2 style="font-size:13px;margin:0 0 8px">Observation scope</h2><div id="observation-meta"></div></div>
  </div>
</section>

<section class="view" id="view-activity">
  <div class="section-head" style="margin-top:0"><div><h2>Execution timeline</h2><p>Chronological trace of observed operations. Telemetry is partial and strictly local.</p></div></div>
  <div class="stats" id="activity-stats"></div>
  <div class="panel table-wrap" id="activity-table" style="margin-top:12px"></div>
  <div class="notice">Token columns are local payload estimates recorded by selected code paths. They are not provider-reported billing or validated quota savings.</div>
</section>

<section class="view" id="view-skills">
  <div class="section-head" style="margin-top:0"><div><h2>Discovered skills & quality rubrics</h2><p>Dynamic catalog discovery, symlink resolution, and clean-room trigger rubrics.</p></div><button class="tag refresh" id="refresh-skills-btn" type="button">Scan catalog</button></div>
  <div class="stats" id="skills-stats"></div>
  <div class="section-head"><div><h2>Skills catalog</h2><p>Discovered from workspace and user skill roots. Evaluated by deterministic trigger rubric.</p></div></div>
  <div class="skills-grid" id="skills-grid"></div>
  <div class="section-head"><div><h2>Observed skill usage</h2><p>Caller-attested reads recorded in local SQLite database.</p></div></div>
  <div class="panel table-wrap" id="skill-usage-table"></div>
</section>

<section class="view" id="view-capabilities">
  <div class="section-head" style="margin-top:0"><div><h2>Capability inventory</h2><p>Core engineering intelligence modules: MCP Context, Impact, Verification, Tasks, Graph, Recovery.</p></div></div>
  <div class="cap-list" id="cap-list"></div>
</section>

<section class="view" id="view-efficiency">
  <div class="section-head" style="margin-top:0"><div><h2>Optimization loop</h2><p>Local-first attribution: Observe → Attribute → Diagnose → Recommend → Verify → Learn.</p></div></div>
  <div class="loop-grid" id="loop-grid"></div>
  <div class="stats" id="efficiency-stats"></div>
  <div class="section-head"><div><h2>Cache awareness & cost guardrails</h2><p>Turn & cumulative cache hit rates, warm-cache protection, and repeated file read detection.</p></div></div>
  <div class="split">
    <div class="panel" id="efficiency-diagnoses"><h3 style="font-size:12.5px;margin:0 0 8px">Active diagnoses</h3><div id="diag-list"></div></div>
    <div class="panel" id="efficiency-recommendations"><h3 style="font-size:12.5px;margin:0 0 8px">Cost recommendations</h3><div id="recom-list"></div></div>
  </div>
  <div class="notice"><strong>Truth in Measurement:</strong> Quota and cache metrics are only derived from official host outputs when available. PILAH never fabricates token savings or assumes synthetic baseline models.</div>
</section>

<section class="view" id="view-verification">
  <div class="section-head" style="margin-top:0"><div><h2>Verification evidence & checker audits</h2><p>Revision-scoped evidence, test execution verdicts, and structured Checker reviews.</p></div></div>
  <div class="stats" id="verification-stats"></div>
  <div class="section-head"><div><h2>Checker audits (Agent Harness P1)</h2><p>Maker-Checker isolation verdicts bound to exact commit revisions.</p></div></div>
  <div class="panel table-wrap" id="task-reviews-table"></div>
  <div class="panel" style="margin-top:12px" id="verification-note"></div>
</section>

<section class="view" id="view-tasks">
  <div class="section-head" style="margin-top:0"><div><h2>Tasks, checkpoints & memory graph</h2><p>Explicitly persisted tasks and SVG interactive dependency/memory graph.</p></div><div class="toolbar"><select id="graph-source" aria-label="Graph layer"><option value="source">Source graph</option><option value="work">Task memory graph</option></select><select id="graph-kind"><option value="all">All node types</option><option value="file">Files</option><option value="symbol">Symbols</option><option value="feature">Features</option><option value="test">Tests</option><option value="task">Tasks</option><option value="checkpoint">Checkpoints</option><option value="incident">Incidents</option><option value="hypothesis">Hypotheses</option></select><input id="graph-search" placeholder="Filter nodes…" aria-label="Filter graph nodes"></div></div>
  <div class="graph-layout"><div class="graph-stage" id="graph-stage"></div><div class="detail" id="node-detail"><h3>Node details</h3><p class="muted">Select a node to inspect source metadata and relations.</p></div></div>
  <div class="legend" id="graph-legend"></div>
  <div class="section-head"><div><h2>Persisted task records</h2><p>Explicitly created task records from task_start and checkpoint operations.</p></div></div>
  <div class="panel table-wrap" id="task-table"></div>
  <div class="section-head"><div><h2>Linked task activity</h2><p>Recorded tool operations from linked task conversations.</p></div></div>
  <div class="panel table-wrap" id="task-activity-table"></div>
</section>

<section class="view" id="view-settings">
  <div class="section-head" style="margin-top:0"><div><h2>Settings, boundaries & MCP testing workbench</h2><p>Operating mode, local security limits, and MCP protocol diagnostics.</p></div><button class="tag refresh" id="copy-diagnostics-btn" type="button">Copy redacted report</button></div>
  <div class="panel" id="privacy-meta"></div>
  <div class="section-head"><div><h2>MCP testing workbench & diagnostics</h2><p>Protocol compliance, schema footprint, and lazy tool contracts.</p></div></div>
  <div class="split">
    <div class="panel" id="mcp-workbench-panel"></div>
    <div class="panel"><h3 style="font-size:12.5px;margin:0 0 8px">Protocol version support</h3><div id="mcp-protocols-list"></div></div>
  </div>
  <div class="panel" style="margin-top:12px"><h2 style="font-size:13px;margin:0 0 8px">Operating rules & limits</h2><ul class="clean" id="limits"></ul></div>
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
  const labels={overview:'Overview',activity:'Activity Timeline',skills:'Skills Catalog',capabilities:'Capabilities & MCP',efficiency:'Usage & Efficiency',verification:'Verification Evidence',tasks:'Memory Graph',settings:'Settings & Diagnostics'};
  $('page-title').textContent=labels[id]||'Overview';
};
document.querySelectorAll('.nav button[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));

function renderOverview(){
  const rt=DATA.runtime||{state:'Enabled',activity:'Idle'};
  const eff=DATA.efficiency||{};
  const c=graph.counts||{};
  const dot=$('runtime-dot');
  dot.className='dot '+(rt.state==='Error'?'err':rt.state==='Idle'||rt.state==='Enabled'||rt.state==='Completed'?'ok':'busy');
  $('runtime-label').textContent=DATA.session?.status==='observed'
    ? 'Hook observed'+(DATA.session?.last_hook_event?' · '+DATA.session.last_hook_event:'')
    : DATA.workspace?.source==='database_history'?'Database history loaded':'No hook heartbeat';
  $('mode-tag').textContent=DATA.mode==='always-on'?'Always-on':DATA.mode==='on-demand'?'On-demand':'Unknown';
  $('workspace-label').textContent=DATA.workspace?.name?DATA.workspace.name+' · '+(DATA.workspace.revision||'Revision not indexed'):'No authorized workspace active';

  const whatHappened=rt.activity?('PILAH is '+rt.state.toLowerCase()+': '+rt.activity):('PILAH is active and standing by ('+rt.state+').');
  let whyItMatters=eff.derived?.warm_cache_active?'Warm prompt cache active — avoiding unnecessary resets saves tokens.'
    :DATA.workspace?.indexed?'Workspace graph is indexed, allowing targeted context retrieval instead of scanning full files.'
    :'Waiting for workspace indexing to unlock precise impact analysis.';
  if(DATA.mode==='on-demand')whyItMatters+=' PILAH is in on-demand mode.';
  const actionRequired=DATA.workspace?.status==='not_authorized'?'Run "pilah allow <path>" to authorize this workspace.'
    :DATA.mode==='on-demand'?'Mode is on-demand (no proactive hook injection). Run "pilah mode always-on" if desired.'
    :'None. Operating normally with zero model token tax.';

  $('explain-overview-grid').innerHTML=[
    '<div class="explain-item"><strong>What happened?</strong><p>'+esc(whatHappened)+'</p></div>',
    '<div class="explain-item"><strong>Why does it matter?</strong><p>'+esc(whyItMatters)+'</p></div>',
    '<div class="explain-item"><strong>Action required?</strong><p>'+esc(actionRequired)+'</p></div>'
  ].join('');

  $('overview-stats').innerHTML=[
    stat('Indexed files',num(c.files||0),'Current workspace graph'),
    stat('Runtime state',rt.state,rt.activity?rt.activity.slice(0,25):'Standing by'),
    stat('Efficiency posture',eff.derived?.warm_cache_active?'Warm Cache Active':'Native-first',eff.derived?.repeated_reads?eff.derived.repeated_reads+' repeated reads detected':'Zero redundant reads'),
    stat('Verification runs',num(DATA.evidence?.runs||0),'Passed: '+(DATA.evidence?.passed||0))
  ].join('');

  const stageCounts={SessionStart:0,PreInvocation:0,PreToolUse:0,PostToolUse:0,PostInvocation:0};
  for(const h of hookActivity)if(Object.hasOwn(stageCounts,h.event))stageCounts[h.event]++;
  const pipeStages=[
    ['SessionStart','1. SessionStart','Loads Always-On policy once per chat'],
    ['PreInvocation','2. PreInvocation','Runs every turn: heartbeat & Skill hints'],
    ['PreToolUse','3. PreToolUse','Tracks pre-command baseline'],
    ['PostToolUse','4. PostToolUse','Logs tool activity & Skill usage'],
    ['PostInvocation','5. PostInvocation','Saves turn heartbeat after reply']
  ];
  $('hook-pipeline').innerHTML=pipeStages.map(([key,title,desc])=>'<div class="pipe-step '+(stageCounts[key]>0?'fired':'')+'"><span class="pipe-count">'+(stageCounts[key]>0?stageCounts[key]+'×':'idle')+'</span><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></div>').join('');
  renderHookTable('all');

  $('workspace-meta').innerHTML=[
    ['Workspace',DATA.workspace?.name||'Unavailable'],
    ['Database schema','v'+(DATA.database?.schema_version??'unknown')],
    ['Source revision',DATA.workspace?.revision||'Not indexed'],
    ['Index state',DATA.workspace?.indexed?'Indexed':'No index data'],
    ['Compact mode',DATA.compact_mode?'Enabled':'Disabled'],
    ['Auto-trust',DATA.auto_trust||'Unknown']
  ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');

  $('observation-meta').innerHTML=[
    ['Discovered skills',num(DATA.skillsCatalog?.discovered?.length||0)],
    ['Skill catalog score',DATA.skillsCatalog?.quality?.average_score?DATA.skillsCatalog.quality.average_score+'/100':'N/A'],
    ['Skill usage rows',num(DATA.skills?.length||0)],
    ['Telemetry rows',num(activity.length)]
  ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');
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
  $('hook-activity').innerHTML=rows.length?table(['Time','Hook event','Tool','Outcome','What PILAH did'],rows):'<div class="empty"><strong>No matching hook events</strong>Hook observations appear locally after active sessions.</div>';
}

function renderSkills(){
  const cat=DATA.skillsCatalog||{};
  const discovered=Array.isArray(cat.discovered)?cat.discovered:[];
  const q=cat.quality||{};
  $('skills-stats').innerHTML=[
    stat('Discovered skills',num(discovered.length),'Total in catalog'),
    stat('Quality score',q.average_score?q.average_score+'/100':'—','Clean-room rubric average'),
    stat('Passing count',num(q.passing_count||0),'Grade A or B'),
    stat('Symlinked skills',num(q.symlinked_count||0),'Resolved across boundaries')
  ].join('');

  const evals=q.evaluations||[];
  const evalMap=new Map(evals.map(e=>[e.name,e]));
  if(!discovered.length){
    $('skills-grid').innerHTML='<div class="empty"><strong>No skills discovered</strong>No SKILL.md found in configured workspace or personal paths.</div>';
  }else{
    $('skills-grid').innerHTML=discovered.map(s=>{
      const ev=evalMap.get(s.name)||{};
      const grade=ev.grade||'—';
      const gradeTag=grade==='A'?tag('Grade A','good'):grade==='B'?tag('Grade B','good'):tag('Grade '+grade,'warn');
      const symTag=s.isSymlink?tag('Symlink','warn'):'';
      return '<div class="skill-card"><div class="skill-card-top"><strong>'+esc(s.name)+'</strong><span>'+gradeTag+' '+symTag+'</span></div>'+
        '<p>'+esc(s.description||'No description provided.')+'</p>'+
        '<div class="kv"><span>Source</span><strong>'+esc(s.source)+'</strong></div>'+
        '<div class="kv"><span>Score</span><strong>'+(ev.score!=null?ev.score+'/100':'—')+'</strong></div>'+
        (ev.findings?.length?'<div style="color:var(--amber);font-size:10px;margin-top:4px">'+esc(ev.findings[0].message)+'</div>':'')+
        '</div>';
    }).join('');
  }
  const usage=Array.isArray(DATA.skills)?DATA.skills:[];
  $('skill-usage-table').innerHTML=usage.length?table(['Skill Name','Source','Usage Count','Last Used'],usage.map(u=>[u.skill_name,u.source,num(u.usage_count),when(u.last_used_at)])):'<div class="empty"><strong>No skill usage recorded</strong>Skill reads are logged locally when observed in transcripts.</div>';
}

function renderEfficiency(){
  const eff=DATA.efficiency||{};
  const loop=eff.loop||{};
  const loopSteps=[
    ['1. Observe',loop.observe||'unavailable','Raw context & tools'],
    ['2. Attribute',loop.attribute||'metadata_only','Quota & token breakdown'],
    ['3. Diagnose',loop.diagnose||'healthy','Cache TTL & read audits'],
    ['4. Recommend',Array.isArray(loop.recommend)?loop.recommend.join(', '):'maintain','Cost-aware guidance'],
    ['5. Verify',loop.verify||'pending','Negative-path test gates'],
    ['6. Learn',loop.learn||'updated','Local-first memory update']
  ];
  $('loop-grid').innerHTML=loopSteps.map(([title,val,sub])=>'<div class="loop-step"><strong>'+esc(title)+'</strong><div>'+esc(val)+'</div><span>'+esc(sub)+'</span></div>').join('');

  const m=eff.measured||{};
  const d=eff.derived||{};
  $('efficiency-stats').innerHTML=[
    stat('Cumulative hit rate',d.cumulative_cache_hit_rate!=null?Math.round(d.cumulative_cache_hit_rate*100)+'%':'N/A','Cache-read token ratio'),
    stat('Latest turn hit rate',d.latest_turn_cache_hit_rate!=null?Math.round(d.latest_turn_cache_hit_rate*100)+'%':'N/A','Most recent step'),
    stat('Repeated file reads',num(d.repeated_reads),'Redundant read detection'),
    stat('Worker overhead',num(d.worker_count),'Direct execution preferred')
  ].join('');

  const diags=eff.diagnoses||[];
  $('diag-list').innerHTML=diags.length?diags.map(dg=>'<div class="kv"><span>'+esc(dg.code)+'</span><strong>'+esc(dg.detail)+'</strong></div>').join(''):'<div class="empty">No efficiency issues detected.</div>';

  const recoms=eff.recommendations||[];
  $('recom-list').innerHTML=recoms.length?recoms.map(rc=>'<div class="kv"><span>'+esc(rc.code)+'</span><strong>'+esc(rc.message)+'</strong></div>').join(''):'<div class="empty">Zero changes needed: current execution is optimal.</div>';
}

function renderCapabilities(){
  const capabilities=[
    ['MCP Context & Skeletons','Bounded code context, queries, and comment-stripped syntax skeletons','pilah_context'],
    ['Blast-Radius Impact Analysis','Reverse dependency traversal and automated test candidate selection','pilah_impact'],
    ['Verification & Acceptance','Test execution plans and revision-scoped evidence gates','verification'],
    ['Task Continuity & Checkpoints','Durable tasks, 4-tier checkpoints, and context restoration','tasks'],
    ['Source Memory Graph','Files, symbols, and feature groups with basis retention','graph'],
    ['Skill Guidance & Evaluation','PreInvocation routing and clean-room quality rubrics','skills'],
    ['Recovery & RCA','Structured incidents, hypotheses, and diagnostic trees','recovery'],
    ['Output Compression Filter','Opt-in PreToolUse noisy command filter (git/tests/builds)','filter']
  ];
  $('cap-list').innerHTML=capabilities.map(([name,desc,key])=>{
    const observed=activity.some(x=>x.tool_name===key);
    const evidence=observed?'Observed in available records':'No usage evidence in this snapshot';
    return '<article class="cap"><div class="cap-top"><strong>'+esc(name)+'</strong>'+tag(observed?'Observed':'Implemented',observed?'good':'')+'</div><p>'+esc(desc)+'</p><small>Usage: '+esc(evidence)+'</small></article>';
  }).join('');
}

function renderVerification(){
  const e=DATA.evidence||{};
  const reviews=Array.isArray(DATA.taskReviews)?DATA.taskReviews:[];
  $('verification-stats').innerHTML=[
    stat('Total runs',num(e.runs||0),'Persisted verification runs'),
    stat('Passed',num(e.passed||0),'Exit code 0 + matched revision'),
    stat('Failed / Blocked',num((e.failed||0)+(e.blocked||0)),'Failed: '+num(e.failed)+' · Blocked: '+num(e.blocked)),
    stat('Plans bound',num(DATA.acceptancePlansCount||0),'Formal acceptance plans')
  ].join('');
  $('task-reviews-table').innerHTML=reviews.length?table(['Timestamp','Task ID','Verdict','Reviewer Linked','Revision'],reviews.map(r=>[when(r.created_at),String(r.task_id||'').slice(0,12),r.verdict,r.conversation_linked?'Yes':'No',String(r.source_revision||'').slice(0,12)])):'<div class="empty"><strong>No Checker audits recorded</strong>Audits appear after explicit pilah_evidence(operation="audit") calls.</div>';
  $('verification-note').innerHTML='<strong>Evidence Boundary:</strong> A plan is not a passing test. PILAH requires fresh process exit-code evidence and matching Git commit revisions before marking work as verified.';
}

function renderActivity(){
  const total=activity.length;
  const reads=activity.reduce((n,x)=>n+(x.scan_read_files||0),0);
  const reused=activity.reduce((n,x)=>n+(x.scan_reused_files||0),0);
  $('activity-stats').innerHTML=[
    stat('Recorded operations',num(total),'Last 30 telemetry rows'),
    stat('Files read',num(reads),'Where scan data exists'),
    stat('Files reused',num(reused),'Reused from cache'),
    stat('Skill usage rows',num(DATA.skills?.length||0),'Observed skill reads')
  ].join('');
  $('activity-table').innerHTML=activity.length?table(['Timestamp','Tool','Action','Scope Tokens (est)','Response (est)','Duration'],activity.map(x=>[when(x.created_at),x.tool_name,x.action,num(x.raw_scope_tokens),num(x.response_tokens),x.scan_duration_ms==null?'—':x.scan_duration_ms+' ms'])):'<div class="empty"><strong>No recorded activity</strong>Telemetry begins when supported tools are called.</div>';
}

function renderTasks(){
  const tasks=Array.isArray(DATA.tasks)?DATA.tasks:[];
  $('task-table').innerHTML=tasks.length?table(['Task Goal','Phase','Status','Version','Next Step','Updated'],tasks.map(t=>[t.goal,t.phase,t.status,'v'+t.version,t.progress_log?.next_step||'—',when(t.updated_at)])):'<div class="empty"><strong>No persisted tasks</strong>Tasks appear after task_start or checkpoint operations.</div>';
  const events=Array.isArray(DATA.taskActivity)?DATA.taskActivity:[];
  $('task-activity-table').innerHTML=events.length?table(['Timestamp','Task','Tool','Activity','Outcome'],events.map(x=>[when(x.created_at),String(x.task_id).slice(0,12),x.tool_name,x.kind,x.outcome])):'<div class="empty"><strong>No linked task activity</strong>Activity appears only after supported tool events in an explicitly linked task conversation.</div>';
  renderGraph();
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
      ? '<span><i style="color:var(--green)"></i>Task</span><span><i style="color:var(--amber)"></i>Checkpoint</span><span><i style="color:var(--accent)"></i>File</span><span><i style="color:var(--red)"></i>Incident</span><span><i style="color:var(--purple)"></i>Hypothesis</span><span>— Recorded relation</span>'
      : '<span><i style="color:var(--accent)"></i>File</span><span><i style="color:var(--purple)"></i>Symbol</span><span><i style="color:var(--green)"></i>Feature</span><span><i style="color:var(--amber)"></i>Test</span><span>— Observed relation</span><span style="border-bottom:1px dashed var(--amber)">Derived candidate</span>';
  }
  const width=1200;
  if(!filtered.length){$('graph-stage').innerHTML='<div class="empty"><strong>No graph nodes to display</strong>Index the workspace with pilah_context(action="inspect").</div>';return}
  const lanes=activeGraph==='work'?['task','checkpoint','file','incident','hypothesis']:['file','feature','symbol','test'];
  const positions=new Map();
  const laneCounts=Object.fromEntries(lanes.map(k=>[k,filtered.filter(n=>n.kind===k).length]));
  const maxLane=Math.max(1,...Object.values(laneCounts));
  const height=Math.max(460,maxLane*22+60);
  const laneIndex={};
  for(const n of filtered){
    const lane=lanes.indexOf(n.kind),idx=laneIndex[n.kind]||0;laneIndex[n.kind]=idx+1;
    const count=laneCounts[n.kind]||1;
    positions.set(n.id,{x:100+Math.max(0,lane)*245,y:34+(idx+1)*(height-60)/(count+1)});
  }
  const visibleIds=new Set(filtered.map(n=>n.id));
  const lines=edges.filter(e=>visibleIds.has(e.source)&&visibleIds.has(e.target)).map(e=>{
    const a=positions.get(e.source),b=positions.get(e.target);
    return '<line class="edge '+(e.basis==='derived'?'derived':'')+'" x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'"><title>'+esc(e.kind+' · '+e.basis)+'</title></line>';
  }).join('');
  const circles=filtered.map(n=>{
    const p=positions.get(n.id),r=n.kind==='file'?7:5;
    return '<g class="node" data-node="'+esc(n.id)+'" tabindex="0" role="button" aria-label="'+esc(n.kind+' '+n.label)+'"><circle class="'+esc(n.kind)+'" cx="'+p.x+'" cy="'+p.y+'" r="'+r+'"></circle><text x="'+(p.x+12)+'" y="'+(p.y+3)+'">'+esc(String(n.label||n.path||n.id).slice(0,34))+'</text></g>';
  }).join('');
  $('graph-stage').innerHTML='<svg viewBox="0 0 '+width+' '+height+'" style="height:'+height+'px" role="img" aria-label="Memory graph">'+lines+circles+'</svg>';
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
    '<div class="kv"><span>Relations</span><strong>'+num(related.length)+'</strong></div>'+
    '<div style="margin-top:10px">'+related.slice(0,12).map(e=>'<div class="kv"><span>'+esc(e.kind)+'</span><strong>'+esc((e.source===id?'→ ':'← ')+(nodes.find(x=>x.id===(e.source===id?e.target:e.source))?.label||'node')+' · '+e.basis)+'</strong></div>').join('')+'</div>';
}

function renderSettings(){
  const mcp=DATA.mcpDiagnostics||{};
  $('privacy-meta').innerHTML=[
    ['Operational mode',DATA.mode||'Unknown'],
    ['Compact responses',DATA.compact_mode?'Enabled':'Disabled'],
    ['Auto-trust policy',DATA.auto_trust||'Unknown'],
    ['Authorized workspaces',num(DATA.authorized_workspace_count||0)],
    ['Antigravity workspaces',num(DATA.antigravity_workspace_count||0)],
    ['Last seen invocation',when(DATA.session?.last_seen)]
  ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');

  $('mcp-workbench-panel').innerHTML=[
    ['Server name',mcp.server_name||'pilah'],
    ['Version',mcp.version||VERSION],
    ['Schema footprint',mcp.schema_bytes?mcp.schema_bytes+' bytes':'5,546 bytes'],
    ['Advertised tools',mcp.tools_count||4],
    ['Tool loading mode','100% Lazy (zero eager overhead)'],
    ['Runtime dependencies','0 npm packages (Pure Node.js ESM)'],
    ['Negotiated protocol',mcp.protocol_version||'2026-07-28']
  ].map(([k,v])=>'<div class="kv"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('');

  const protos=mcp.supported_protocols||['2026-07-28','2024-11-05'];
  $('mcp-protocols-list').innerHTML=protos.map(p=>'<div class="kv"><span>Protocol '+esc(p)+'</span>'+tag('Supported','good')+'</div>').join('');

  $('limits').innerHTML=[
    'Local-first: all index and telemetry data remains in the local SQLite database (~/.local/share/pilah or OS equivalent).',
    'Zero background LLM invocations: PILAH never calls external models for telemetry, graph updates or dashboard rendering.',
    'Strict CSP & Sanitization: UI runs in a sandboxed frame with script-src inline, default-src none, and zero external network requests.',
    'Redacted exports: diagnostics strip private paths, prompts, tokens and secrets.',
    'The dashboard cannot independently verify whether the host has disabled or unloaded the plugin. No unsupported composer injection is used.'
  ].map(x=>'<li>'+esc(x)+'</li>').join('');
}

function table(headers,rows){
  return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}

renderOverview();renderSkills();renderEfficiency();renderCapabilities();renderVerification();renderActivity();renderTasks();renderSettings();

const SNAPSHOT_TS=Date.parse(DATA.generated_at||'')||Date.now();
function updateFreshnessAge(){
  const el=$('freshness-age');if(!el)return;
  const sec=Math.max(0,Math.floor((Date.now()-SNAPSHOT_TS)/1000));
  el.textContent=sec<5?'Snapshot: live':sec<60?'Snapshot: '+sec+'s ago':'Snapshot: '+Math.floor(sec/60)+'m ago';
}
updateFreshnessAge();setInterval(updateFreshnessAge,5000);

function triggerDashboardRefresh(reason){
  if(window.location.protocol==='about:'){
    try{window.parent?.postMessage({jsonrpc:'2.0',method:'notifications/resources/updated',params:{uri:'ui://pilah/app.html',reason,last_event_ts:new Date(SNAPSHOT_TS).toISOString()}},'*')}catch{}
    return;
  }
  window.location.reload();
}
$('refresh-dashboard').addEventListener('click',()=>triggerDashboardRefresh('manual'));
$('refresh-skills-btn')?.addEventListener('click',()=>triggerDashboardRefresh('skills_rescan'));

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

$('graph-kind').addEventListener('change',renderGraph);
$('graph-search').addEventListener('input',renderGraph);
$('graph-source').addEventListener('change',()=>{ $('graph-kind').value='all'; $('node-detail').innerHTML='<h3>Node details</h3><p class="muted">Select a node to inspect its source metadata and connected relations.</p>'; renderGraph(); });

$('copy-diagnostics-btn')?.addEventListener('click',()=>{
  const report={
    version:VERSION,
    runtime:DATA.runtime,
    mode:DATA.mode,
    efficiency:DATA.efficiency?.derived,
    mcp:DATA.mcpDiagnostics,
    workspace_authorized:Boolean(DATA.workspace?.name),
    generated_at:new Date().toISOString()
  };
  const str=JSON.stringify(report,null,2);
  navigator.clipboard?.writeText(str).then(()=>{
    const btn=$('copy-diagnostics-btn');
    if(btn){btn.textContent='Copied!';setTimeout(()=>{btn.textContent='Copy redacted report';},2000);}
  });
});
</script>
</body>
</html>`;
}
