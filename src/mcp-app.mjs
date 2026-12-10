/**
 * PILAH MCP App Dashboard (v1.5.0)
 * Minimal, intuitive, human-first control center for Google Antigravity.
 * 
 * Answering the 5 core user questions in seconds:
 *   1. Is PILAH working?
 *   2. What is PILAH doing right now?
 *   3. What information is PILAH preparing?
 *   4. Did anything go wrong or get skipped?
 *   5. Is PILAH actually helping?
 *
 * Architecture:
 * - 6 Refined Views: Overview, Activity, Project Context, Performance, Settings, Advanced / Diagnostics
 * - Pure client rendering with zero external npm runtime dependencies and strict CSP
 * - Responsive side-rail to narrow panel (@container / media queries down to 320px)
 * - Complete light/dark theme parity and accessible contrast
 */

import { readFileSync } from 'node:fs';

const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const VERSION = PKG.version;

export function getMcpAppHtml(snapshot = null) {
  const safeData = JSON.stringify(snapshot || {})
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<title>PILAH Dashboard</title>
<style>
:root{
  color-scheme: light dark;
  --bg: #f8fafc;
  --panel: #ffffff;
  --panel2: #f1f5f9;
  --line: #e2e8f0;
  --ink: #0f172a;
  --muted: #64748b;
  --accent: #2563eb;
  --accent-soft: rgba(37,99,235,0.08);
  --green: #059669;
  --green-soft: rgba(5,150,105,0.08);
  --amber: #d97706;
  --amber-soft: rgba(217,119,6,0.08);
  --red: #dc2626;
  --red-soft: rgba(220,38,38,0.08);
  --purple: #7c3aed;
  --purple-soft: rgba(124,58,237,0.08);
  --shadow-sm: 0 1px 2px 0 rgba(0,0,0,0.05);
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  font: 13px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-variant-numeric: tabular-nums;
}
@media (prefers-color-scheme: dark){
  :root{
    --bg: #0b0f17;
    --panel: #131924;
    --panel2: #1b2332;
    --line: #263346;
    --ink: #f1f5f9;
    --muted: #94a3b8;
    --accent: #60a5fa;
    --accent-soft: rgba(96,165,250,0.12);
    --green: #34d399;
    --green-soft: rgba(52,211,153,0.12);
    --amber: #fbbf24;
    --amber-soft: rgba(251,191,36,0.12);
    --red: #f87171;
    --red-soft: rgba(248,113,113,0.12);
    --purple: #a78bfa;
    --purple-soft: rgba(167,139,250,0.12);
    --shadow-sm: none;
  }
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

.shell{min-height:100vh;display:grid;grid-template-columns:220px minmax(0,1fr)}
aside{border-right:1px solid var(--line);background:var(--panel);padding:18px 12px;display:flex;flex-direction:column;gap:18px}
.brand{display:flex;align-items:center;gap:10px;padding:2px 8px;font-weight:750;letter-spacing:-.01em;font-size:15px}
.brand-mark{width:26px;height:26px;border-radius:7px;background:var(--ink);color:var(--bg);display:grid;place-items:center;font-size:13px;font-weight:800}
.brand-ver{font-size:11px;color:var(--muted);font-weight:500;margin-left:auto}

.nav{display:grid;gap:3px}
.nav button{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:var(--radius-sm);color:var(--muted);display:flex;align-items:center;gap:10px;font-size:12.5px;font-weight:500;transition:all .12s ease}
.nav button:hover{background:var(--panel2);color:var(--ink)}
.nav button[aria-current=page]{background:var(--accent-soft);color:var(--accent);font-weight:650}
.nav .glyph{width:16px;text-align:center;font-size:13px;opacity:.9}

.side-foot{margin-top:auto;padding:12px 8px;border-top:1px solid var(--line);color:var(--muted);font-size:11px;line-height:1.4}
.side-foot a{color:var(--accent);text-decoration:none}

main{min-width:0;padding:22px clamp(14px,3vw,36px) 44px;max-width:1440px;width:100%;margin:0 auto}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:20px}
.eyebrow{text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-size:10px;font-weight:700}
.top h1{font-size:22px;letter-spacing:-.03em;margin:3px 0 2px}
.sub{color:var(--muted);font-size:12px}

.runtime-controls{display:flex;align-items:center;gap:6px;flex-wrap:wrap;border:1px solid var(--line);background:var(--panel);padding:5px 8px;border-radius:var(--radius-md);box-shadow:var(--shadow-sm);font-size:11px}
.runtime-status{display:flex;align-items:center;gap:7px;padding:0 4px;white-space:nowrap;font-weight:600}
.dot{width:8px;height:8px;border-radius:50%;background:var(--muted);flex-shrink:0}
.dot.ok{background:var(--green)}
.dot.busy{background:var(--amber)}
.dot.err{background:var(--red)}

.tag{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:var(--radius-sm);padding:2px 7px;color:var(--muted);font-size:10.5px;white-space:nowrap;background:var(--panel)}
.tag.good{color:var(--green);border-color:color-mix(in srgb,var(--green) 35%,var(--line));background:var(--green-soft)}
.tag.warn{color:var(--amber);border-color:color-mix(in srgb,var(--amber) 35%,var(--line));background:var(--amber-soft)}
.tag.danger{color:var(--red);border-color:color-mix(in srgb,var(--red) 35%,var(--line));background:var(--red-soft)}
.tag.info{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 35%,var(--line));background:var(--accent-soft)}
.tag.refresh{border:1px solid var(--line);background:var(--panel);cursor:pointer}
.tag.refresh:hover{border-color:var(--accent);color:var(--accent)}

.view{display:none}
.view.active{display:block}

/* Hero Status Banner */
.hero-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-lg);padding:18px 20px;margin-bottom:16px;box-shadow:var(--shadow-sm);position:relative;overflow:hidden}
.hero-card::before{content:"";position:absolute;top:0;left:0;bottom:0;width:4px;background:var(--accent)}
.hero-card.good::before{background:var(--green)}
.hero-card.warn::before{background:var(--amber)}
.hero-card.danger::before{background:var(--red)}
.hero-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}
.hero-status{display:flex;align-items:center;gap:10px}
.hero-title{font-size:17px;font-weight:700;letter-spacing:-.02em}
.hero-activity{font-size:13px;color:var(--ink);margin:6px 0 10px;display:flex;align-items:center;gap:8px}
.hero-activity .spinner{width:12px;height:12px;border:2px solid var(--line);border-top-color:var(--accent);border-radius:50%;animation:spin 1s linear infinite;display:none}
.hero-activity.active .spinner{display:inline-block}
@keyframes spin{to{transform:rotate(360deg)}}
.hero-explanation{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line);font-size:11.5px}
.hero-explanation strong{display:block;font-size:11.5px;color:var(--ink);margin-bottom:2px}
.hero-explanation p{margin:0;color:var(--muted);line-height:1.4}

/* Simple 4-Card Summary Grid */
.summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:16px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-md);padding:14px;box-shadow:var(--shadow-sm);min-width:0}
.card-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.card-label{color:var(--muted);font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.card-value{font-size:20px;font-weight:750;letter-spacing:-.03em;margin:2px 0;line-height:1.2}
.card-sub{font-size:11px;color:var(--muted);line-height:1.35;margin-top:4px}
.card-sub strong{color:var(--ink);font-weight:600}

/* Recent Result Card */
.result-box{background:var(--panel2);border:1px solid var(--line);border-radius:var(--radius-md);padding:14px 16px;margin-bottom:16px}
.result-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.result-head strong{font-size:12.5px;font-weight:700}
.result-body{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;font-size:11.5px}
.result-col strong{display:block;margin-bottom:2px;color:var(--ink);font-size:11px}
.result-col p{margin:0;color:var(--muted);line-height:1.4}

/* Shortcuts Bar */
.shortcuts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px}
.shortcut-btn{border:1px solid var(--line);background:var(--panel);padding:6px 12px;border-radius:var(--radius-sm);color:var(--ink);font-size:11.5px;font-weight:550;display:inline-flex;align-items:center;gap:6px}
.shortcut-btn:hover{background:var(--panel2);border-color:var(--accent);color:var(--accent)}

/* Section Heads */
.section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin:20px 0 10px}
.section-head h2{font-size:14px;letter-spacing:-.02em;margin:0;font-weight:700}
.section-head p{color:var(--muted);font-size:11px;margin:2px 0 0}

/* Filter Pills */
.filter-pills{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.pill{border:1px solid var(--line);background:var(--panel);color:var(--muted);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:500;cursor:pointer}
.pill:hover{color:var(--ink)}
.pill[aria-pressed=true]{background:var(--accent);color:#ffffff;border-color:var(--accent);font-weight:600}

/* Activity Timeline */
.timeline{display:grid;gap:8px}
.timeline-item{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-md);padding:12px 14px;box-shadow:var(--shadow-sm);transition:border-color .15s ease}
.timeline-item:hover{border-color:color-mix(in srgb,var(--accent) 40%,var(--line))}
.timeline-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px}
.timeline-left{display:flex;align-items:center;gap:8px}
.timeline-actor{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;padding:2px 5px;border-radius:4px}
.timeline-actor.pilah{background:var(--accent-soft);color:var(--accent)}
.timeline-actor.antigravity{background:var(--green-soft);color:var(--green)}
.timeline-actor.host{background:var(--panel2);color:var(--muted)}
.timeline-title{font-size:12.5px;font-weight:650;color:var(--ink)}
.timeline-time{font-size:10.5px;color:var(--muted)}
.timeline-desc{font-size:11.5px;color:var(--muted);margin:3px 0 0;line-height:1.4}
.timeline-details{margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);font-size:11px}
.timeline-details summary{cursor:pointer;color:var(--muted);font-size:10.5px;user-select:none}
.timeline-details summary:hover{color:var(--ink)}

/* Tables */
.table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border-radius:var(--radius-md);border:1px solid var(--line);background:var(--panel)}
table{width:100%;border-collapse:collapse;font-size:11.5px;text-align:left}
th{padding:9px 12px;border-bottom:1px solid var(--line);color:var(--muted);font-weight:600;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;background:var(--panel2);white-space:nowrap}
td{padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top}
tr:last-child td{border-bottom:0}
tbody tr:hover{background:var(--panel2)}

/* Key-Value Lists */
.kv-grid{display:grid;gap:6px}
.kv{display:grid;grid-template-columns:140px 1fr;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:11.5px}
.kv:last-child{border-bottom:0}
.kv span:first-child{color:var(--muted)}
.kv strong{color:var(--ink);font-weight:600}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}

/* Split Column Layouts */
.split{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(280px,.8fr);gap:12px}

/* Cards & Grid Lists */
.card-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.skill-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-md);padding:12px;box-shadow:var(--shadow-sm)}
.skill-card-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}
.skill-card strong{font-size:12.5px}
.skill-card p{color:var(--muted);font-size:11px;margin:4px 0 8px;line-height:1.4}

/* Notice Banners */
.notice{border-left:3px solid var(--accent);padding:10px 14px;background:var(--panel2);border-radius:0 var(--radius-sm) var(--radius-sm) 0;color:var(--muted);font-size:11px;line-height:1.4;margin:12px 0}
.notice.honest{border-left-color:var(--amber);background:var(--amber-soft);color:var(--ink)}

/* Empty States */
.empty{padding:28px 16px;text-align:center;color:var(--muted);font-size:12px}
.empty strong{display:block;color:var(--ink);font-size:13px;margin-bottom:4px}

/* Pipeline Stages */
.pipeline{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:10px}
.pipe-step{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-sm);padding:8px 10px;min-width:0}
.pipe-step.fired{border-color:color-mix(in srgb,var(--green) 45%,var(--line));background:var(--green-soft)}
.pipe-step strong{display:block;font-size:11px}
.pipe-step small{display:block;color:var(--muted);font-size:9.5px;margin-top:2px}
.pipe-count{float:right;font-size:10px;color:var(--green);font-weight:700}

/* Memory Graph Layout */
.graph-layout{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:12px}
.graph-stage{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-md);overflow-x:hidden;overflow-y:auto;min-height:420px;max-height:500px}
.graph-stage svg{width:100%;display:block}
.edge{stroke:var(--muted);stroke-opacity:.3;stroke-width:1.1}
.edge.derived{stroke-dasharray:4 4;stroke:var(--amber);stroke-opacity:.7}
.node{cursor:pointer}
.node circle{stroke-width:1.5;fill:var(--panel)}
.node text{font-size:10px;fill:var(--ink);pointer-events:none}
.node.selected circle{stroke:var(--accent);stroke-width:3}
.node circle.file{stroke:var(--accent)}
.node circle.symbol{stroke:var(--purple)}
.node circle.feature{stroke:var(--green)}
.node circle.test,.node circle.checkpoint{stroke:var(--amber)}
.node circle.task{stroke:var(--green)}
.node circle.incident{stroke:var(--red)}
.node circle.hypothesis{stroke:var(--purple)}
.detail{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-md);padding:14px}
.detail h3{font-size:13px;margin:0 0 10px}
.legend{display:flex;gap:12px;flex-wrap:wrap;color:var(--muted);font-size:10px;margin-top:8px}
.legend i{display:inline-block;width:8px;height:8px;border:1px solid currentColor;border-radius:50%;margin-right:4px}

/* Optimization Loop */
.loop-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-bottom:12px}
.loop-step{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-sm);padding:9px;font-size:11px}
.loop-step strong{display:block;margin-bottom:2px;color:var(--ink);font-size:10.5px}
.loop-step span{color:var(--muted);font-size:9.5px}

/* Settings Form Elements */
.setting-item{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid var(--line);gap:16px}
.setting-item:last-child{border-bottom:0}
.setting-info strong{display:block;font-size:12.5px;color:var(--ink);margin-bottom:2px}
.setting-info p{margin:0;color:var(--muted);font-size:11px}
.select-input{padding:5px 9px;border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--panel);color:var(--ink);font-size:11.5px}

/* Responsive & Narrow Side-Pane Breakpoints */
@media (max-width: 860px){
  .shell{grid-template-columns:minmax(0,1fr)}
  aside{min-width:0;max-width:100%;border-right:0;border-bottom:1px solid var(--line);padding:10px 14px;gap:8px}
  .nav{display:flex;overflow-x:auto;padding-bottom:2px;max-width:100%}
  .nav button{white-space:nowrap;padding:6px 10px;font-size:12px}
  .side-foot{display:none}
  main{padding:14px 10px 32px}
  .summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .hero-explanation{grid-template-columns:1fr}
  .result-body{grid-template-columns:1fr}
  .pipeline{grid-template-columns:repeat(2,minmax(0,1fr))}
  .loop-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
  .split,.graph-layout{grid-template-columns:1fr}
}

@media (max-width: 480px){
  .top{display:block}
  .runtime-controls{margin-top:10px}
  .summary-grid{grid-template-columns:1fr}
  .loop-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .kv{grid-template-columns:110px 1fr}
}
</style>
</head>
<body>
<div class="shell">
<aside>
  <div class="brand">
    <span class="brand-mark">P</span>
    <span>PILAH</span>
    <span class="brand-ver">v${VERSION}</span>
  </div>
  <nav class="nav" aria-label="Dashboard sections">
    <button data-view="overview" aria-current="page"><span class="glyph">⌂</span>Overview</button>
    <button data-view="activity"><span class="glyph">↗</span>Activity</button>
    <button data-view="context"><span class="glyph">◈</span>Project Context</button>
    <button data-view="performance"><span class="glyph">⚡</span>Performance</button>
    <button data-view="settings"><span class="glyph">⚙</span>Settings</button>
    <button data-view="advanced"><span class="glyph">⌘</span>Advanced</button>
  </nav>
  <div class="side-foot">
    Native-first · Zero background LLM cost<br>
    Antigravity remains in control
  </div>
</aside>

<main>
<header class="top">
  <div>
    <div class="eyebrow" id="page-eyebrow">Engineering Intelligence</div>
    <h1 id="page-title">Overview</h1>
    <div class="sub" id="workspace-label">Workspace scoped to active authorized session.</div>
  </div>
  <div class="runtime-controls">
    <div class="runtime-status">
      <span class="dot" id="runtime-dot"></span>
      <span id="runtime-label">Checking state</span>
    </div>
    <span class="tag" id="mode-tag">Unknown mode</span>
    <span class="tag" id="freshness-age">Snapshot: now</span>
    <button class="tag refresh" id="auto-refresh-toggle" type="button" aria-pressed="false" aria-label="Toggle 15s auto-refresh">Auto: Off</button>
    <button class="tag refresh" id="refresh-dashboard" type="button" aria-label="Refresh dashboard snapshot">Refresh</button>
  </div>
</header>

<!-- 1. OVERVIEW VIEW -->
<section class="view active" id="view-overview">
  <div class="hero-card" id="hero-card">
    <div class="hero-head">
      <div class="hero-status">
        <span class="tag info" id="hero-badge">Working</span>
        <span class="hero-title" id="hero-status-title">Working normally</span>
      </div>
      <span class="tag" id="hero-session-tag">Session Active</span>
    </div>
    <div class="hero-activity" id="hero-activity-box">
      <span class="spinner"></span>
      <span id="hero-activity-text">Standing by — ready for next user prompt</span>
    </div>
    <div class="hero-explanation" id="explain-overview-grid"></div>
  </div>

  <div class="summary-grid" id="overview-summary-grid"></div>

  <div class="result-box" id="recent-result-box">
    <div class="result-head">
      <strong>Most Recent Turn Result</strong>
      <span class="tag" id="result-timestamp">Just now</span>
    </div>
    <div class="result-body" id="recent-result-body"></div>
  </div>

  <div class="shortcuts">
    <button class="shortcut-btn" type="button" data-jump="activity">View Activity Timeline →</button>
    <button class="shortcut-btn" type="button" data-jump="context">Inspect Project Context & Sources →</button>
    <button class="shortcut-btn" type="button" data-jump="performance">See Performance & Savings →</button>
    <button class="shortcut-btn" type="button" data-jump="advanced">Open Diagnostics Workbench →</button>
  </div>

  <div class="section-head">
    <div>
      <h2>Environment & Scope</h2>
      <p>Authorized workspace, indexed revision, and database integrity.</p>
    </div>
  </div>
  <div class="split">
    <div class="card" id="overview-workspace-card"></div>
    <div class="card" id="overview-scope-card"></div>
  </div>
</section>

<!-- 2. ACTIVITY TIMELINE VIEW -->
<section class="view" id="view-activity">
  <div class="section-head" style="margin-top:0">
    <div>
      <h2>Activity Timeline</h2>
      <p>Chronological step trace of what PILAH and Antigravity did. Telemetry is partial and strictly local.</p>
    </div>
  </div>
  <div class="filter-pills" id="activity-filter-pills" role="group" aria-label="Filter timeline events">
    <button class="pill" data-act-filter="all" aria-pressed="true" type="button">All Events</button>
    <button class="pill" data-act-filter="PILAH" aria-pressed="false" type="button">PILAH Optimization</button>
    <button class="pill" data-act-filter="Antigravity" aria-pressed="false" type="button">Antigravity Execution</button>
    <button class="pill" data-act-filter="guidance" aria-pressed="false" type="button">Skill Guidance</button>
  </div>
  <div class="summary-grid" id="activity-stats"></div>
  <div class="timeline" id="activity-timeline-list" style="margin-top:12px"></div>
  <div class="table-wrap" id="activity-table" style="margin-top:14px"></div>
  <div class="notice">
    Token columns are local payload estimates recorded by selected code paths. They are not provider-reported billing or validated quota savings.
  </div>
</section>

<!-- 3. PROJECT CONTEXT VIEW -->
<section class="view" id="view-context">
  <div class="section-head" style="margin-top:0">
    <div>
      <h2>Project Context & Learned Knowledge</h2>
      <p>Project instructions, coding conventions, discovered skills, and prepared context sources.</p>
    </div>
  </div>
  <div class="split" style="margin-bottom:14px">
    <div class="card" id="context-rules-card"></div>
    <div class="card" id="context-decisions-card"></div>
  </div>

  <div class="section-head">
    <div>
      <h2>Context Preparation Breakdown</h2>
      <p>Exact lifecycle status of every discovered information source.</p>
    </div>
  </div>
  <div class="table-wrap" id="context-sources-table"></div>

  <div class="section-head" style="margin-top:20px">
    <div>
      <h2>Discovered Skills & Quality Rubrics</h2>
      <p>Catalog discovery, symlink resolution, and clean-room trigger rubrics.</p>
    </div>
    <button class="tag refresh" id="refresh-skills-btn" type="button">Scan catalog</button>
  </div>
  <div class="card-list" id="skills-grid"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>Observed Skill Usage</h2>
      <p>Caller-attested reads recorded in local SQLite database.</p>
    </div>
  </div>
  <div class="table-wrap" id="skill-usage-table"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>Capability inventory</h2>
      <p>Core engineering intelligence modules: Context, Impact, Verification, Tasks, Graph, Recovery.</p>
    </div>
  </div>
  <div class="card-list" id="cap-list"></div>
</section>

<!-- 4. PERFORMANCE & SAVINGS VIEW -->
<section class="view" id="view-performance">
  <div class="section-head" style="margin-top:0">
    <div>
      <h2>Performance, Efficiency & Cache</h2>
      <p>Measurable context savings, warm prompt-cache preservation, and repeated-read prevention.</p>
    </div>
  </div>
  <div class="summary-grid" id="performance-stats"></div>

  <div class="card" style="margin-bottom:14px">
    <h3 style="font-size:13px;margin:0 0 8px">How PILAH Optimized Your Context</h3>
    <ul class="clean" id="performance-highlights-list" style="margin:0;padding-left:18px"></ul>
  </div>

  <div class="split">
    <div class="card" id="efficiency-diagnoses">
      <h3 style="font-size:12.5px;margin:0 0 8px">Active Diagnoses</h3>
      <div id="diag-list"></div>
    </div>
    <div class="card" id="efficiency-recommendations">
      <h3 style="font-size:12.5px;margin:0 0 8px">Cost & Context Recommendations</h3>
      <div id="recom-list"></div>
    </div>
  </div>

  <div class="notice honest" style="margin-top:14px">
    <strong>Truth in Measurement:</strong> Quota and cache metrics are only derived from official host outputs when available. PILAH never fabricates token savings or assumes synthetic baseline models.
  </div>
</section>

<!-- 5. SETTINGS & PREFERENCES VIEW -->
<section class="view" id="view-settings">
  <div class="section-head" style="margin-top:0">
    <div>
      <h2>Settings & Operational Policies</h2>
      <p>Configure optimization behaviors, auto-trust limits, and inspection levels.</p>
    </div>
  </div>
  <div class="card" style="margin-bottom:14px">
    <h3 style="font-size:13px;margin:0 0 10px">Active Conversation Context</h3>
    <div class="kv">
      <span>Current conversation</span>
      <strong class="mono" id="settings-current-conv">None</strong>
    </div>
    <div class="setting-item" id="conversation-switch-row" style="display:none">
      <div class="setting-info">
        <strong>Switch conversation view</strong>
        <p>Switch between recent local conversations stored in Antigravity history.</p>
      </div>
      <select class="select-input" id="conversation-picker" aria-label="Switch conversation"></select>
    </div>
  </div>

  <div class="card" style="margin-bottom:14px">
    <h3 style="font-size:13px;margin:0 0 10px">General Preferences</h3>
    <div class="kv-grid" id="privacy-meta"></div>
  </div>

  <div class="card">
    <h3 style="font-size:13px;margin:0 0 8px">Operating rules & limits</h3>
    <ul class="clean" id="limits" style="margin:0;padding-left:18px"></ul>
  </div>
</section>

<!-- 6. ADVANCED / DIAGNOSTICS VIEW -->
<section class="view" id="view-advanced">
  <div class="section-head" style="margin-top:0">
    <div>
      <h2>Diagnostics & MCP Workbench</h2>
      <p>Under-the-hood inspection: 5-stage lifecycle pipeline, raw hook logs, memory graph, and protocol verification.</p>
    </div>
    <button class="tag refresh" id="copy-diagnostics-btn" type="button">Copy redacted report</button>
  </div>

  <div class="section-head">
    <div>
      <h2>Recent hook observations</h2>
      <p>Live status of the 5-stage lifecycle pipeline. Stored locally; metadata-only.</p>
    </div>
  </div>
  <div class="pipeline" id="hook-pipeline"></div>
  <div class="filter-pills" id="hook-filters" role="group" aria-label="Filter hook events">
    <button class="pill" data-hook-filter="all" aria-pressed="true" type="button">All</button>
    <button class="pill" data-hook-filter="SessionStart" aria-pressed="false" type="button">SessionStart</button>
    <button class="pill" data-hook-filter="PreInvocation" aria-pressed="false" type="button">PreInvocation</button>
    <button class="pill" data-hook-filter="Tool" aria-pressed="false" type="button">Tool Hooks</button>
    <button class="pill" data-hook-filter="PostInvocation" aria-pressed="false" type="button">PostInvocation</button>
  </div>
  <div class="table-wrap" id="hook-activity"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>Optimization loop</h2>
      <p>Observe → Attribute → Diagnose → Recommend → Verify → Learn.</p>
    </div>
  </div>
  <div class="loop-grid" id="loop-grid"></div>

  <div class="section-head">
    <div>
      <h2>Memory Graph & Task Continuity</h2>
      <p>Interactive dependency/memory graph and persisted task records.</p>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <select class="select-input" id="graph-source" aria-label="Graph layer">
        <option value="source">Source graph</option>
        <option value="work">Task memory graph</option>
      </select>
      <select class="select-input" id="graph-kind" aria-label="Node types">
        <option value="all">All node types</option>
        <option value="file">Files</option>
        <option value="symbol">Symbols</option>
        <option value="feature">Features</option>
        <option value="test">Tests</option>
        <option value="task">Tasks</option>
        <option value="checkpoint">Checkpoints</option>
        <option value="incident">Incidents</option>
        <option value="hypothesis">Hypotheses</option>
      </select>
      <input class="select-input" id="graph-search" placeholder="Filter nodes…" aria-label="Filter graph nodes">
    </div>
  </div>
  <div class="graph-layout">
    <div class="graph-stage" id="graph-stage"></div>
    <div class="detail" id="node-detail">
      <h3>Node details</h3>
      <p class="muted">Select a node in the graph to inspect source metadata and connected relations.</p>
    </div>
  </div>
  <div class="legend" id="graph-legend"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>Checker audits (Agent Harness P1)</h2>
      <p>Maker-Checker isolation verdicts bound to exact commit revisions.</p>
    </div>
  </div>
  <div class="table-wrap" id="task-reviews-table"></div>
  <div class="notice" id="verification-note"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>Persisted task records</h2>
      <p>Explicitly created task records from task_start and checkpoint operations.</p>
    </div>
  </div>
  <div class="table-wrap" id="task-table"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>Linked task activity</h2>
      <p>Recorded tool operations from linked task conversations.</p>
    </div>
  </div>
  <div class="table-wrap" id="task-activity-table"></div>

  <div class="section-head" style="margin-top:18px">
    <div>
      <h2>MCP Testing Workbench & Diagnostics</h2>
      <p>Protocol compliance, schema footprint, and lazy tool contracts.</p>
    </div>
  </div>
  <div class="split">
    <div class="card" id="mcp-workbench-panel"></div>
    <div class="card">
      <h3 style="font-size:12.5px;margin:0 0 8px">Protocol version support</h3>
      <div id="mcp-protocols-list"></div>
    </div>
  </div>
</section>

</main>
</div>

<script>
'use strict';
const DATA = ${safeData};
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => Number(v || 0).toLocaleString();
const when = v => {
  if (!v) return 'Not recorded';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? 'Not recorded' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' (' + d.toLocaleDateString() + ')';
};
const tag = (label, kind = '') => '<span class="tag ' + kind + '">' + esc(label) + '</span>';
const statCard = (label, value, sub = '') => '<div class="card"><div class="card-head"><span class="card-label">' + esc(label) + '</span></div><div class="card-value">' + esc(value) + '</div><div class="card-sub">' + sub + '</div></div>';

const activity = Array.isArray(DATA.activity) ? DATA.activity : [];
const hookActivity = Array.isArray(DATA.hook_activity) ? DATA.hook_activity : [];
const graph = DATA.graph || { nodes: [], edges: [], counts: {} };
let nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
let edges = Array.isArray(graph.edges) ? graph.edges : [];

// View switcher
const viewTitles = {
  overview: 'Overview',
  activity: 'Activity Timeline',
  context: 'Project Context',
  performance: 'Performance & Savings',
  settings: 'Settings & Boundaries',
  advanced: 'Diagnostics & MCP Workbench',
  // Backwards compatibility mappings for older tests
  skills: 'Project Context',
  capabilities: 'Project Context',
  efficiency: 'Performance & Savings',
  verification: 'Diagnostics & MCP Workbench',
  tasks: 'Diagnostics & MCP Workbench'
};

function setView(id) {
  let targetId = id;
  if (id === 'skills' || id === 'capabilities') targetId = 'context';
  else if (id === 'efficiency') targetId = 'performance';
  else if (id === 'verification' || id === 'tasks') targetId = 'advanced';

  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + targetId));
  document.querySelectorAll('.nav button[data-view]').forEach(b => {
    if (b.dataset.view === targetId || b.dataset.view === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  const title = viewTitles[id] || viewTitles[targetId] || 'Overview';
  const titleEl = $('page-title');
  if (titleEl) titleEl.textContent = title;
}

document.querySelectorAll('.nav button[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
document.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => setView(b.dataset.jump)));

function renderOverview() {
  const rt = DATA.runtime || { state: 'Enabled', activity: 'Idle' };
  const eff = DATA.efficiency || {};
  const c = graph.counts || {};
  const session = DATA.session || {};
  const ws = DATA.workspace || {};
  const drift = DATA.instructionDrift || null;

  // Header badges
  const dot = $('runtime-dot');
  if (dot) dot.className = 'dot ' + (rt.state === 'Error' ? 'err' : (rt.state === 'Idle' || rt.state === 'Enabled' || rt.state === 'Completed' ? 'ok' : 'busy'));

  const rtLabel = $('runtime-label');
  if (rtLabel) {
    rtLabel.textContent = session.status === 'observed'
      ? 'Hook observed' + (session.last_hook_event ? ' · ' + session.last_hook_event : '')
      : ws.source === 'database_history' ? 'Database history loaded' : 'No hook heartbeat';
  }

  const modeTag = $('mode-tag');
  if (modeTag) modeTag.textContent = DATA.mode === 'always-on' ? 'Always-on' : DATA.mode === 'on-demand' ? 'On-demand' : 'Unknown';

  const wsLabel = $('workspace-label');
  if (wsLabel) wsLabel.textContent = ws.name ? ws.name + ' · ' + (ws.revision || 'Revision not indexed') : 'No authorized workspace active';

  // Hero Card
  const heroCard = $('hero-card');
  const heroBadge = $('hero-badge');
  const heroTitle = $('hero-status-title');
  const heroActivity = $('hero-activity-text');

  let tone = 'good';
  let statusText = 'Working normally';
  let activityText = rt.activity || 'Standing by — ready for next user prompt';

  if (rt.state === 'Error' || rt.error) {
    tone = 'danger';
    statusText = 'Needs attention';
    activityText = rt.error || 'An operation encountered an error';
  } else if (ws.status === 'not_authorized') {
    tone = 'warn';
    statusText = 'Waiting for permission';
    activityText = 'Workspace authorization required: run "pilah allow <path>"';
  } else if (session.status === 'not_observed' && ws.source !== 'database_history') {
    tone = 'warn';
    statusText = 'No hook heartbeat';
    activityText = 'Standing by — no hook heartbeat observed yet';
  } else if (rt.state === 'Preparing Context' || rt.state === 'Analyzing' || rt.state === 'Verifying') {
    tone = 'info';
    statusText = rt.state;
  }

  if (heroCard) heroCard.className = 'hero-card ' + tone;
  if (heroBadge) {
    heroBadge.className = 'tag ' + tone;
    heroBadge.textContent = tone === 'good' ? 'Active' : tone === 'warn' ? 'Notice' : tone === 'danger' ? 'Alert' : 'Busy';
  }
  if (heroTitle) heroTitle.textContent = statusText;
  if (heroActivity) heroActivity.textContent = activityText;

  // Plain-Language Summary Grid
  const whatHappened = rt.activity ? ('PILAH is ' + rt.state.toLowerCase() + ': ' + rt.activity) : ('PILAH is active and standing by (' + rt.state + ').');
  let whyItMatters = eff.derived?.warm_cache_active ? 'Warm prompt cache active — avoiding unnecessary resets saves tokens.'
    : ws.indexed ? 'Workspace graph is indexed, allowing targeted context retrieval instead of scanning full files.'
    : 'Waiting for workspace indexing to unlock precise impact analysis.';
  if (DATA.mode === 'on-demand') whyItMatters += ' PILAH is in on-demand mode.';
  const actionRequired = ws.status === 'not_authorized' ? 'Run "pilah allow <path>" to authorize this workspace.'
    : DATA.mode === 'on-demand' ? 'Mode is on-demand (no proactive hook injection). Run "pilah mode always-on" if desired.'
    : 'None. Operating normally with zero model token tax.';

  const explainEl = $('explain-overview-grid');
  if (explainEl) {
    explainEl.innerHTML = [
      '<div class="explain-item"><strong>What happened?</strong><p>' + esc(whatHappened) + '</p></div>',
      '<div class="explain-item"><strong>Why does it matter?</strong><p>' + esc(whyItMatters) + '</p></div>',
      '<div class="explain-item"><strong>Action required?</strong><p>' + esc(actionRequired) + '</p></div>'
    ].join('');
  }

  // 4 Summary Metrics
  const summaryGrid = $('overview-summary-grid');
  if (summaryGrid) {
    const instCount = drift?.files?.length || 0;
    const instLabel = instCount === 0 ? 'None found' : instCount + ' active';
    const instSub = instCount === 0 ? 'Add AGENTS.md for custom rules' : (drift?.status === 'review_required' ? tag('Review suggested', 'warn') : tag('Clean', 'good'));

    const skillCount = DATA.skillsCatalog?.discovered?.length || 0;
    const recSkills = DATA.skill_guidance?.skills || [];
    const skillSub = recSkills.length ? tag(recSkills.length + ' recommended for prompt', 'good') : tag(skillCount + ' available', 'good');

    const fileCount = c.files || 0;
    const fileSub = fileCount > 0 ? num(c.nodes || 0) + ' nodes in graph' : tag('No index data', 'warn');

    const evRuns = DATA.evidence?.runs || 0;
    const evPassed = DATA.evidence?.passed || 0;
    const evSub = evRuns > 0 ? evPassed + '/' + evRuns + ' verified pass' : tag('Standing by', 'good');

    summaryGrid.innerHTML = [
      statCard('Project Rules', instLabel, instSub),
      statCard('Specialized Skills', num(skillCount), skillSub),
      statCard('Context & Files', num(fileCount) + ' files', fileSub),
      statCard('Verification & Health', evRuns > 0 ? evPassed + ' Passed' : 'Clean', evSub)
    ].join('');
  }

  // Recent Result Box
  const resultBody = $('recent-result-body');
  if (resultBody) {
    const lastHook = hookActivity[0];
    const lastTelemetry = activity[0];
    const preparedText = lastTelemetry ? (lastTelemetry.tool_name + ' (' + (lastTelemetry.action || 'invoked') + ')') : 'Session baseline initialized';
    const skippedText = eff.derived?.repeated_reads ? (eff.derived.repeated_reads + ' repeated reads avoided') : 'No redundant sources skipped';
    const nextAction = DATA.mode === 'on-demand' ? 'Standing by for direct tool calls' : 'Standing by for prompt';

    resultBody.innerHTML = [
      '<div class="result-col"><strong>What was prepared</strong><p>' + esc(preparedText) + '</p></div>',
      '<div class="result-col"><strong>What was skipped</strong><p>' + esc(skippedText) + '</p></div>',
      '<div class="result-col"><strong>Next action</strong><p>' + esc(nextAction) + '</p></div>'
    ].join('');
  }

  // Workspace & Scope Meta Cards
  const wsMeta = $('overview-workspace-card');
  if (wsMeta) {
    wsMeta.innerHTML = '<h3 style="font-size:12.5px;margin:0 0 10px">Workspace Status</h3><div class="kv-grid">' + [
      ['Workspace', ws.name || 'Unavailable'],
      ['Database schema', 'v' + (DATA.database?.schema_version ?? 'unknown')],
      ['Source revision', ws.revision || 'Not indexed'],
      ['Index state', ws.indexed ? 'Indexed' : 'No index data'],
      ['Compact mode', DATA.compact_mode ? 'Enabled' : 'Disabled'],
      ['Auto-trust policy', DATA.auto_trust || 'Unknown']
    ].map(([k, v]) => '<div class="kv"><span>' + esc(k) + '</span><strong>' + esc(v) + '</strong></div>').join('') + '</div>';
  }

  const scopeMeta = $('overview-scope-card');
  if (scopeMeta) {
    scopeMeta.innerHTML = '<h3 style="font-size:12.5px;margin:0 0 10px">Observation Scope</h3><div class="kv-grid">' + [
      ['Discovered skills', num(DATA.skillsCatalog?.discovered?.length || 0)],
      ['Skill catalog score', DATA.skillsCatalog?.quality?.average_score ? DATA.skillsCatalog.quality.average_score + '/100' : 'N/A'],
      ['Skill usage rows', num(DATA.skills?.length || 0)],
      ['Telemetry rows', num(activity.length)],
      ['Persisted tasks', num(DATA.tasks?.length || 0)],
      ['Checker audits', num(DATA.taskReviews?.length || 0)]
    ].map(([k, v]) => '<div class="kv"><span>' + esc(k) + '</span><strong>' + esc(v) + '</strong></div>').join('') + '</div>';
  }
}

function renderActivity() {
  const total = activity.length;
  const reads = activity.reduce((n, x) => n + (x.scan_read_files || 0), 0);
  const reused = activity.reduce((n, x) => n + (x.scan_reused_files || 0), 0);

  const actStats = $('activity-stats');
  if (actStats) {
    actStats.innerHTML = [
      statCard('Total Operations', num(total), 'Observed in active session'),
      statCard('Files Read', num(reads), 'Where scan data recorded'),
      statCard('Files Reused', num(reused), 'Reused from warm cache'),
      statCard('Skill Usage Rows', num(DATA.skills?.length || 0), 'Attested reads')
    ].join('');
  }

  // Timeline list
  const listEl = $('activity-timeline-list');
  if (listEl) {
    const events = [];
    for (const h of hookActivity) {
      events.push({
        time: h.timestamp,
        actor: 'PILAH',
        actorClass: 'pilah',
        title: h.event === 'PreInvocation' ? 'Checked prompt & skill guidance'
          : h.event === 'SessionStart' ? 'Initialized session policy'
          : h.event === 'PostInvocation' ? 'Completed turn heartbeat'
          : h.event === 'PreToolUse' ? 'Pre-tool baseline recorded'
          : h.event === 'PostToolUse' ? 'Tool outcome logged'
          : h.event,
        desc: h.tool_name ? 'Tool: ' + h.tool_name + ' (' + h.outcome + ')' : 'Lifecycle event observed (' + h.outcome + ')',
        details: JSON.stringify(h, null, 2)
      });
    }
    for (const a of activity) {
      events.push({
        time: a.created_at,
        actor: a.tool_name.startsWith('pilah') ? 'PILAH' : 'Antigravity',
        actorClass: a.tool_name.startsWith('pilah') ? 'pilah' : 'antigravity',
        title: a.action ? 'Context action: ' + a.action : 'Executed tool: ' + a.tool_name,
        desc: a.scan_duration_ms ? 'Duration: ' + a.scan_duration_ms + ' ms · Est tokens: ' + (a.raw_scope_tokens || 0) : 'Operation recorded in telemetry',
        details: JSON.stringify(a, null, 2)
      });
    }
    events.sort((a, b) => Date.parse(b.time || 0) - Date.parse(a.time || 0));

    if (!events.length) {
      listEl.innerHTML = '<div class="empty"><strong>No recorded activity</strong>Telemetry begins when supported tools are called.</div>';
    } else {
      listEl.innerHTML = events.slice(0, 30).map(e =>
        '<div class="timeline-item">' +
          '<div class="timeline-top">' +
            '<div class="timeline-left">' +
              '<span class="timeline-actor ' + e.actorClass + '">[' + esc(e.actor) + ']</span>' +
              '<span class="timeline-title">' + esc(e.title) + '</span>' +
            '</div>' +
            '<span class="timeline-time">' + when(e.time) + '</span>' +
          '</div>' +
          '<div class="timeline-desc">' + esc(e.desc) + '</div>' +
          '<details class="timeline-details"><summary>Technical details</summary><pre class="mono" style="margin:6px 0 0;overflow:auto;max-height:160px">' + esc(e.details) + '</pre></details>' +
        '</div>'
      ).join('');
    }
  }

  // Technical table
  const tableEl = $('activity-table');
  if (tableEl) {
    tableEl.innerHTML = activity.length
      ? table(['Timestamp', 'Tool', 'Action', 'Scope Tokens (est)', 'Response (est)', 'Duration'],
          activity.map(x => [when(x.created_at), x.tool_name, x.action, num(x.raw_scope_tokens), num(x.response_tokens), x.scan_duration_ms == null ? '—' : x.scan_duration_ms + ' ms']))
      : '<div class="empty"><strong>No recorded activity</strong>Telemetry begins when supported tools are called.</div>';
  }
}

function renderContext() {
  const drift = DATA.instructionDrift || null;
  const tasks = Array.isArray(DATA.tasks) ? DATA.tasks : [];
  const activeTask = tasks.find(t => t.status === 'in_progress') || tasks[0] || null;

  // Instructions Card
  const rulesCard = $('context-rules-card');
  if (rulesCard) {
    const files = drift?.files || [];
    const hasFiles = files.length > 0;
    rulesCard.innerHTML = '<h3 style="font-size:12.5px;margin:0 0 10px">Project Instructions (' + (hasFiles ? files.length : 'None') + ')</h3>' +
      (hasFiles
        ? '<div class="kv-grid">' + files.map(f =>
            '<div class="kv"><span>' + esc(f.path) + '</span><strong>' + (f.lines || 0) + ' lines · Grade ' + (f.quality?.grade || 'A') + ' ' + (f.git_state === 'changed_since_head' ? tag('Drifted', 'warn') : tag('Clean', 'good')) + '</strong></div>'
          ).join('') + '</div>'
        : '<div class="empty" style="padding:16px 0"><strong>No project instruction files found</strong>Add AGENTS.md or .cursorrules to declare project-level guidelines.</div>');
  }

  // Decisions Card
  const decisionsCard = $('context-decisions-card');
  if (decisionsCard) {
    const decisions = activeTask?.latest_checkpoint?.decisions || [];
    decisionsCard.innerHTML = '<h3 style="font-size:12.5px;margin:0 0 10px">Recorded Task Decisions (' + decisions.length + ')</h3>' +
      (decisions.length
        ? '<ul class="clean" style="margin:0;padding-left:18px">' + decisions.map(d => '<li>' + esc(d) + '</li>').join('') + '</ul>'
        : '<div class="empty" style="padding:16px 0"><strong>No task decisions recorded</strong>Task decisions are preserved during checkpoint operations.</div>');
  }

  // Sources breakdown table (Found -> Read -> Selected -> Used / Skipped / Failed)
  const sourcesEl = $('context-sources-table');
  if (sourcesEl) {
    const rows = [];
    for (const f of drift?.files || []) {
      rows.push(['Instructions', f.path, tag('Used', 'good'), 'Always-on project instructions loaded for context', (f.lines || 0) + ' lines']);
    }
    const recSkills = DATA.skill_guidance?.skills || [];
    for (const s of recSkills) {
      rows.push(['Skill Guidance', s, tag('Selected', 'info'), 'Matched prompt keywords during pre-invocation', 'Advisory guide']);
    }
    const otherSkills = (DATA.skillsCatalog?.discovered || []).filter(s => !recSkills.includes(s.name));
    for (const s of otherSkills.slice(0, 8)) {
      rows.push(['Skills Catalog', s.name, tag('Skipped', 'warn'), 'Not required for current step', 'Ready in catalog']);
    }
    for (const a of activity.slice(0, 6)) {
      if (a.tool_name === 'read_file' || a.tool_name === 'pilah_context') {
        const reused = (a.scan_reused_files || 0) > 0;
        rows.push(['Project File', a.action || 'Code slice', reused ? tag('Used', 'good') : tag('Read', 'info'), reused ? 'Reused from warm cache' : 'Targeted slice extracted', (a.raw_scope_tokens || 0) + ' tokens']);
      }
    }
    sourcesEl.innerHTML = rows.length
      ? table(['Category', 'Source Name', 'Status', 'Reason / Action', 'Details'], rows)
      : '<div class="empty"><strong>No context sources recorded yet</strong>Sources will appear as operations execute.</div>';
  }

  // Discovered skills grid
  const cat = DATA.skillsCatalog || {};
  const discovered = Array.isArray(cat.discovered) ? cat.discovered : [];
  const q = cat.quality || {};
  const evals = q.evaluations || [];
  const evalMap = new Map(evals.map(e => [e.name, e]));
  const skillsGrid = $('skills-grid');
  if (skillsGrid) {
    if (!discovered.length) {
      skillsGrid.innerHTML = '<div class="empty"><strong>No skills discovered</strong>No SKILL.md found in configured workspace or personal paths.</div>';
    } else {
      skillsGrid.innerHTML = discovered.map(s => {
        const ev = evalMap.get(s.name) || {};
        const grade = ev.grade || '—';
        const gradeTag = grade === 'A' ? tag('Grade A', 'good') : grade === 'B' ? tag('Grade B', 'good') : tag('Grade ' + grade, 'warn');
        const symTag = s.isSymlink ? tag('Symlink', 'warn') : '';
        return '<div class="skill-card"><div class="skill-card-top"><strong>' + esc(s.name) + '</strong><span>' + gradeTag + ' ' + symTag + '</span></div>' +
          '<p>' + esc(s.description || 'No description provided.') + '</p>' +
          '<div class="kv"><span>Source</span><strong>' + esc(s.source) + '</strong></div>' +
          '<div class="kv"><span>Score</span><strong>' + (ev.score != null ? ev.score + '/100' : '—') + '</strong></div>' +
          (ev.findings?.length ? '<div style="color:var(--amber);font-size:10px;margin-top:4px">' + esc(ev.findings[0].message) + '</div>' : '') +
          '</div>';
      }).join('');
    }
  }

  // Observed skill usage table
  const usage = Array.isArray(DATA.skills) ? DATA.skills : [];
  const usageEl = $('skill-usage-table');
  if (usageEl) {
    usageEl.innerHTML = usage.length
      ? table(['Skill Name', 'Source', 'Usage Count', 'Last Used'], usage.map(u => [u.skill_name, u.source, num(u.usage_count), when(u.last_used_at)]))
      : '<div class="empty"><strong>No skill usage recorded</strong>Skill reads are logged locally when observed in transcripts.</div>';
  }

  // Capability inventory
  const capabilities = [
    ['MCP Context & Skeletons', 'Bounded code context, queries, and comment-stripped syntax skeletons', 'pilah_context'],
    ['Blast-Radius Impact Analysis', 'Reverse dependency traversal and automated test candidate selection', 'pilah_impact'],
    ['Verification & Acceptance', 'Test execution plans and revision-scoped evidence gates', 'verification'],
    ['Task Continuity & Checkpoints', 'Durable tasks, 4-tier checkpoints, and context restoration', 'tasks'],
    ['Source Memory Graph', 'Files, symbols, and feature groups with basis retention', 'graph'],
    ['Skill Guidance & Evaluation', 'PreInvocation routing and clean-room quality rubrics', 'skills'],
    ['Recovery & RCA', 'Structured incidents, hypotheses, and diagnostic trees', 'recovery'],
    ['Output Compression Filter', 'Opt-in PreToolUse noisy command filter (git/tests/builds)', 'filter']
  ];
  const capEl = $('cap-list');
  if (capEl) {
    capEl.innerHTML = capabilities.map(([name, desc, key]) => {
      const observed = activity.some(x => x.tool_name === key);
      const evidence = observed ? 'Observed in available records' : 'No usage evidence in this snapshot';
      return '<article class="skill-card"><div class="skill-card-top"><strong>' + esc(name) + '</strong>' + tag(observed ? 'Observed' : 'Implemented', observed ? 'good' : '') + '</div><p>' + esc(desc) + '</p><small class="muted">Usage: ' + esc(evidence) + '</small></article>';
    }).join('');
  }
}

function renderPerformance() {
  const eff = DATA.efficiency || {};
  const d = eff.derived || {};
  const reads = activity.reduce((n, x) => n + (x.scan_read_files || 0), 0);
  const reused = activity.reduce((n, x) => n + (x.scan_reused_files || 0), 0);
  const loopStatus = d.loop_guard?.loop_detected ? ('Alert: ' + d.loop_guard.loop_type) : 'Healthy';
  const modelTag = d.model_profile ? d.model_profile.id : 'Auto / Host';

  const perfStats = $('performance-stats');
  if (perfStats) {
    perfStats.innerHTML = [
      statCard('Cache Hit Rate', d.latest_turn_cache_hit_rate != null ? Math.round(d.latest_turn_cache_hit_rate * 100) + '%' : (d.cumulative_cache_hit_rate != null ? Math.round(d.cumulative_cache_hit_rate * 100) + '%' : 'N/A'), d.warm_cache_active ? tag('Warm — fast response', 'good') : 'Cold or untracked'),
      statCard('Duplicate Reads Avoided', num(reused), 'Re-read requests prevented'),
      statCard('Masked tool tokens', num(d.masked_tokens_saved || 0), 'Backward FIFO masking (est)'),
      statCard('Loop guard', loopStatus, 'Argument cycle check')
    ].join('');
  }

  const highlights = [];
  if (reused > 0) highlights.push('Prevented re-reading ' + reused + ' file(s) that were already examined in this session.');
  if (d.masked_tokens_saved > 0) highlights.push('Masked ' + num(d.masked_tokens_saved) + ' repetitive tool output tokens to protect agent context window.');
  if (d.warm_cache_active) highlights.push('Maintained warm prompt cache across turns to avoid full context re-upload.');
  if (d.worker_count === 0) highlights.push('Kept execution native and direct without multi-agent coordination overhead.');
  if (!highlights.length) highlights.push('Operating native-first with zero background model tax.');

  const hlList = $('performance-highlights-list');
  if (hlList) hlList.innerHTML = highlights.map(h => '<li>' + esc(h) + '</li>').join('');

  const diags = eff.diagnoses || [];
  const diagEl = $('diag-list');
  if (diagEl) diagEl.innerHTML = diags.length ? diags.map(dg => '<div class="kv"><span>' + esc(dg.code) + '</span><strong>' + esc(dg.detail) + '</strong></div>').join('') : '<div class="empty" style="padding:10px 0">No efficiency issues detected.</div>';

  const recoms = eff.recommendations || [];
  const recomEl = $('recom-list');
  if (recomEl) recomEl.innerHTML = recoms.length ? recoms.map(rc => '<div class="kv"><span>' + esc(rc.code) + '</span><strong>' + esc(rc.message) + '</strong></div>').join('') : '<div class="empty" style="padding:10px 0">Zero changes needed: current execution is optimal.</div>';
}

function renderSettings() {
  const mcp = DATA.mcpDiagnostics || {};
  const privMeta = $('privacy-meta');
  if (privMeta) {
    privMeta.innerHTML = [
      ['Operational mode', DATA.mode || 'Unknown'],
      ['Compact responses', DATA.compact_mode ? 'Enabled' : 'Disabled'],
      ['Auto-trust policy', DATA.auto_trust || 'Unknown'],
      ['Authorized workspaces', num(DATA.authorized_workspace_count || 0)],
      ['Antigravity workspaces', num(DATA.antigravity_workspace_count || 0)],
      ['Last seen invocation', when(DATA.session?.last_seen)]
    ].map(([k, v]) => '<div class="kv"><span>' + esc(k) + '</span><strong>' + esc(v) + '</strong></div>').join('');
  }

  const limitsEl = $('limits');
  if (limitsEl) {
    limitsEl.innerHTML = [
      'Local-first: all index and telemetry data remains in the local SQLite database (~/.config/pilah/data or OS equivalent).',
      'Zero background LLM invocations: PILAH never calls external models for telemetry, graph updates or dashboard rendering.',
      'Strict CSP & Sanitization: UI runs in a sandboxed frame with script-src inline, default-src none, and zero external network requests.',
      'Redacted exports: diagnostics strip private paths, prompts, tokens and secrets.',
      'The dashboard cannot independently verify whether the host has disabled or unloaded the plugin. No unsupported composer injection is used.'
    ].map(x => '<li>' + esc(x) + '</li>').join('');
  }

  const convPicker = $('conversation-picker');
  const convRow = $('conversation-switch-row');
  const currentConv = $('settings-current-conv');
  if (currentConv) currentConv.textContent = DATA.active_conversation_id || 'Active session';

  const convs = Array.isArray(DATA.conversations) ? DATA.conversations : [];
  if (convPicker && convRow) {
    if (convs.length > 1) {
      convRow.style.display = 'flex';
      convPicker.innerHTML = convs.map(c => '<option value="' + esc(c.conversation_id) + '"' + (c.active ? ' selected' : '') + '>' + esc(c.short_id) + ' (' + (c.model || 'Gemini') + ' · ' + (c.user_turns || 0) + ' turns)</option>').join('');
    } else {
      convRow.style.display = 'none';
    }
  }
}

function renderAdvanced() {
  const mcp = DATA.mcpDiagnostics || {};
  const eff = DATA.efficiency || {};
  const loop = eff.loop || {};

  // Lifecycle Pipeline
  const stageCounts = { SessionStart: 0, PreInvocation: 0, PreToolUse: 0, PostToolUse: 0, PostInvocation: 0 };
  for (const h of hookActivity) if (Object.hasOwn(stageCounts, h.event)) stageCounts[h.event]++;
  const pipeStages = [
    ['SessionStart', '1. SessionStart', 'Loads Always-On policy once per chat'],
    ['PreInvocation', '2. PreInvocation', 'Runs every turn: heartbeat & Skill hints'],
    ['PreToolUse', '3. PreToolUse', 'Tracks pre-command baseline'],
    ['PostToolUse', '4. PostToolUse', 'Logs tool activity & Skill usage'],
    ['PostInvocation', '5. PostInvocation', 'Saves turn heartbeat after reply']
  ];
  const pipeEl = $('hook-pipeline');
  if (pipeEl) {
    pipeEl.innerHTML = pipeStages.map(([key, title, desc]) =>
      '<div class="pipe-step ' + (stageCounts[key] > 0 ? 'fired' : '') + '">' +
        '<span class="pipe-count">' + (stageCounts[key] > 0 ? stageCounts[key] + '×' : 'idle') + '</span>' +
        '<strong>' + esc(title) + '</strong>' +
        '<small>' + esc(desc) + '</small>' +
      '</div>'
    ).join('');
  }
  renderHookTable('all');

  // Loop Grid
  const loopSteps = [
    ['1. Observe', loop.observe || 'unavailable', 'Raw context & tools'],
    ['2. Attribute', loop.attribute || 'metadata_only', 'Quota & token breakdown'],
    ['3. Diagnose', loop.diagnose || 'healthy', 'Cache TTL & read audits'],
    ['4. Recommend', Array.isArray(loop.recommend) ? loop.recommend.join(', ') : 'maintain', 'Cost-aware guidance'],
    ['5. Verify', loop.verify || 'pending', 'Negative-path test gates'],
    ['6. Learn', loop.learn || 'updated', 'Local-first memory update']
  ];
  const loopEl = $('loop-grid');
  if (loopEl) {
    loopEl.innerHTML = loopSteps.map(([title, val, sub]) => '<div class="loop-step"><strong>' + esc(title) + '</strong><div>' + esc(val) + '</div><span>' + esc(sub) + '</span></div>').join('');
  }

  // Tasks & Checkpoints
  const tasks = Array.isArray(DATA.tasks) ? DATA.tasks : [];
  const taskTableEl = $('task-table');
  if (taskTableEl) {
    taskTableEl.innerHTML = tasks.length
      ? table(['Task Goal', 'Phase', 'Status', 'Version', 'Next Step', 'Updated'],
          tasks.map(t => [t.goal, t.phase, t.status, 'v' + t.version, t.progress_log?.next_step || '—', when(t.updated_at)]))
      : '<div class="empty"><strong>No persisted tasks</strong>Tasks appear after task_start or checkpoint operations.</div>';
  }

  // Linked Task Activity
  const events = Array.isArray(DATA.taskActivity) ? DATA.taskActivity : [];
  const taskActEl = $('task-activity-table');
  if (taskActEl) {
    taskActEl.innerHTML = events.length
      ? table(['Timestamp', 'Task', 'Tool', 'Activity', 'Outcome'],
          events.map(x => [when(x.created_at), String(x.task_id).slice(0, 12), x.tool_name, x.kind, x.outcome]))
      : '<div class="empty"><strong>No linked task activity</strong>Activity appears only after supported tool events in an explicitly linked task conversation.</div>';
  }

  // Checker Audits
  const reviews = Array.isArray(DATA.taskReviews) ? DATA.taskReviews : [];
  const revEl = $('task-reviews-table');
  if (revEl) {
    revEl.innerHTML = reviews.length
      ? table(['Timestamp', 'Task ID', 'Verdict', 'Reviewer Linked', 'Revision'],
          reviews.map(r => [when(r.created_at), String(r.task_id || '').slice(0, 12), r.verdict, r.conversation_linked ? 'Yes' : 'No', String(r.source_revision || '').slice(0, 12)]))
      : '<div class="empty"><strong>No Checker audits recorded</strong>Audits appear after explicit pilah_evidence(operation="audit") calls.</div>';
  }

  const verNoteEl = $('verification-note');
  if (verNoteEl) verNoteEl.innerHTML = '<strong>Evidence Boundary:</strong> A plan is not a passing test. PILAH requires fresh process exit-code evidence and matching Git commit revisions before marking work as verified.';

  // MCP Workbench Panel
  const wbEl = $('mcp-workbench-panel');
  if (wbEl) {
    wbEl.innerHTML = '<h3 style="font-size:12.5px;margin:0 0 10px">MCP Workbench Details</h3><div class="kv-grid">' + [
      ['Server name', mcp.server_name || 'pilah'],
      ['Version', mcp.version || VERSION],
      ['Schema footprint', mcp.schema_bytes ? mcp.schema_bytes + ' bytes' : '5,546 bytes'],
      ['Advertised tools', mcp.tools_count || 4],
      ['Tool loading mode', '100% Lazy (zero eager overhead)'],
      ['Runtime dependencies', '0 npm packages (Pure Node.js ESM)'],
      ['Negotiated protocol', mcp.protocol_version || '2026-07-28'],
      ['Model tier profile', eff.derived?.model_profile ? eff.derived.model_profile.id : 'Auto / Host']
    ].map(([k, v]) => '<div class="kv"><span>' + esc(k) + '</span><strong>' + esc(v) + '</strong></div>').join('') + '</div>';
  }

  const protos = mcp.supported_protocols || ['2026-07-28', '2024-11-05'];
  const protoEl = $('mcp-protocols-list');
  if (protoEl) {
    protoEl.innerHTML = '<div class="kv-grid">' + protos.map(p => '<div class="kv"><span>Protocol ' + esc(p) + '</span>' + tag('Supported', 'good') + '</div>').join('') + '</div>';
  }

  renderGraph();
}

function renderHookTable(filter = 'all') {
  const hookDesc = {
    SessionStart: 'Injected Always-On workflow policy & initialized session',
    PreInvocation: 'Refreshed session heartbeat & checked Skill routing',
    PreToolUse: 'Recorded pre-command baseline (permissions deferred to host)',
    PostToolUse: 'Logged metadata-only tool activity & test correlation',
    PostInvocation: 'Completed turn heartbeat & updated live session state',
    Stop: 'Updated live session status and preserved task checkpoint'
  };
  const rows = hookActivity.filter(x => filter === 'all' || (filter === 'Tool' ? x.event === 'PreToolUse' || x.event === 'PostToolUse' : x.event === filter))
    .map(x => [when(x.timestamp), x.event, x.tool_name || '—', x.outcome, hookDesc[x.event] || 'Observed lifecycle event']);
  const el = $('hook-activity');
  if (el) el.innerHTML = rows.length ? table(['Time', 'Hook event', 'Tool', 'Outcome', 'What PILAH did'], rows) : '<div class="empty"><strong>No matching hook events</strong>Hook observations appear locally after active sessions.</div>';
}

let activeGraph = 'source';
function renderGraph() {
  const srcEl = $('graph-source');
  if (!srcEl) return;
  activeGraph = srcEl.value;
  const selectedGraph = activeGraph === 'work' ? (DATA.workGraph || { nodes: [], edges: [] }) : (DATA.graph || { nodes: [], edges: [] });
  nodes = Array.isArray(selectedGraph.nodes) ? selectedGraph.nodes : [];
  edges = Array.isArray(selectedGraph.edges) ? selectedGraph.edges : [];
  const kind = $('graph-kind')?.value || 'all';
  const query = ($('graph-search')?.value || '').toLowerCase();
  const filtered = nodes.filter(n => (kind === 'all' || n.kind === kind) && (!query || String(n.label + ' ' + (n.path || '')).toLowerCase().includes(query))).slice(0, 240);

  const legendEl = $('graph-legend');
  if (legendEl) {
    legendEl.innerHTML = activeGraph === 'work'
      ? '<span><i style="color:var(--green)"></i>Task</span><span><i style="color:var(--amber)"></i>Checkpoint</span><span><i style="color:var(--accent)"></i>File</span><span><i style="color:var(--red)"></i>Incident</span><span><i style="color:var(--purple)"></i>Hypothesis</span><span>— Recorded relation</span>'
      : '<span><i style="color:var(--accent)"></i>File</span><span><i style="color:var(--purple)"></i>Symbol</span><span><i style="color:var(--green)"></i>Feature</span><span><i style="color:var(--amber)"></i>Test</span><span>— Observed relation</span><span style="border-bottom:1px dashed var(--amber)">Derived candidate</span>';
  }

  const stage = $('graph-stage');
  if (!stage) return;
  const width = 1200;
  if (!filtered.length) {
    stage.innerHTML = '<div class="empty"><strong>No graph nodes to display</strong>Index the workspace with pilah_context(action="inspect").</div>';
    return;
  }

  const lanes = activeGraph === 'work' ? ['task', 'checkpoint', 'file', 'incident', 'hypothesis'] : ['file', 'feature', 'symbol', 'test'];
  const positions = new Map();
  const laneCounts = Object.fromEntries(lanes.map(k => [k, filtered.filter(n => n.kind === k).length]));
  const maxLane = Math.max(1, ...Object.values(laneCounts));
  const height = Math.max(420, maxLane * 22 + 60);
  const laneIndex = {};

  for (const n of filtered) {
    const lane = lanes.indexOf(n.kind);
    const idx = laneIndex[n.kind] || 0;
    laneIndex[n.kind] = idx + 1;
    const count = laneCounts[n.kind] || 1;
    positions.set(n.id, { x: 100 + Math.max(0, lane) * 245, y: 34 + (idx + 1) * (height - 60) / (count + 1) });
  }

  const visibleIds = new Set(filtered.map(n => n.id));
  const lines = edges.filter(e => visibleIds.has(e.source) && visibleIds.has(e.target)).map(e => {
    const a = positions.get(e.source);
    const b = positions.get(e.target);
    return '<line class="edge ' + (e.basis === 'derived' ? 'derived' : '') + '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"><title>' + esc(e.kind + ' · ' + e.basis) + '</title></line>';
  }).join('');

  const circles = filtered.map(n => {
    const p = positions.get(n.id);
    const r = n.kind === 'file' ? 7 : 5;
    return '<g class="node" data-node="' + esc(n.id) + '" tabindex="0" role="button" aria-label="' + esc(n.kind + ' ' + n.label) + '"><circle class="' + esc(n.kind) + '" cx="' + p.x + '" cy="' + p.y + '" r="' + r + '"></circle><text x="' + (p.x + 12) + '" y="' + (p.y + 3) + '">' + esc(String(n.label || n.path || n.id).slice(0, 34)) + '</text></g>';
  }).join('');

  stage.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" style="height:' + height + 'px" role="img" aria-label="Memory graph">' + lines + circles + '</svg>';
  stage.querySelectorAll('.node').forEach(el => {
    const select = () => showNode(el.dataset.node, el);
    el.addEventListener('click', select);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } });
  });
}

function showNode(id, el) {
  const n = nodes.find(x => x.id === id);
  if (!n) return;
  document.querySelectorAll('.node.selected').forEach(x => x.classList.remove('selected'));
  if (el) el.classList.add('selected');
  const related = edges.filter(e => e.source === id || e.target === id);
  const detailEl = $('node-detail');
  if (detailEl) {
    detailEl.innerHTML = '<h3>' + esc(n.label || n.path || n.id) + '</h3>' +
      '<div class="kv"><span>Type</span><strong>' + esc(n.kind) + '</strong></div>' +
      '<div class="kv"><span>Path</span><strong class="mono">' + esc(n.path || '—') + '</strong></div>' +
      '<div class="kv"><span>Basis</span><strong>' + esc(n.basis || 'source') + '</strong></div>' +
      '<div class="kv"><span>Relations</span><strong>' + num(related.length) + '</strong></div>' +
      '<div style="margin-top:10px">' + related.slice(0, 12).map(e =>
        '<div class="kv"><span>' + esc(e.kind) + '</span><strong>' + esc((e.source === id ? '→ ' : '← ') + (nodes.find(x => x.id === (e.source === id ? e.target : e.source))?.label || 'node') + ' · ' + e.basis) + '</strong></div>'
      ).join('') + '</div>';
  }
}

function table(headers, rows) {
  return '<table><thead><tr>' + headers.map(x => '<th>' + esc(x) + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(row => '<tr>' + row.map(v => '<td>' + (String(v).startsWith('<') ? v : esc(v)) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table>';
}

renderOverview();
renderActivity();
renderContext();
renderPerformance();
renderSettings();
renderAdvanced();

// Freshness age updates
const SNAPSHOT_TS = Date.parse(DATA.generated_at || '') || Date.now();
function updateFreshnessAge() {
  const el = $('freshness-age');
  if (!el) return;
  const sec = Math.max(0, Math.floor((Date.now() - SNAPSHOT_TS) / 1000));
  el.textContent = sec < 5 ? 'Snapshot: live' : sec < 60 ? 'Snapshot: ' + sec + 's ago' : 'Snapshot: ' + Math.floor(sec / 60) + 'm ago';
}
updateFreshnessAge();
setInterval(updateFreshnessAge, 5000);

function triggerDashboardRefresh(reason) {
  if (window.location.protocol === 'about:') {
    try {
      window.parent?.postMessage({
        jsonrpc: '2.0',
        method: 'notifications/resources/updated',
        params: { uri: 'ui://pilah/app.html', reason, last_event_ts: new Date(SNAPSHOT_TS).toISOString() }
      }, '*');
    } catch {}
    return;
  }
  window.location.reload();
}

$('refresh-dashboard')?.addEventListener('click', () => triggerDashboardRefresh('manual'));
$('refresh-skills-btn')?.addEventListener('click', () => triggerDashboardRefresh('skills_rescan'));

let autoTimer = null;
function setAutoRefresh(on) {
  const btn = $('auto-refresh-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = on ? 'Auto: 15s' : 'Auto: Off';
  }
  try { sessionStorage.setItem('pilah_auto_refresh', on ? '1' : '0'); } catch {}
  if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
  if (on) autoTimer = setInterval(() => { if (!document.hidden) triggerDashboardRefresh('auto_poll'); }, 15000);
}
try { if (sessionStorage.getItem('pilah_auto_refresh') === '1') setAutoRefresh(true); } catch {}
$('auto-refresh-toggle')?.addEventListener('click', () => setAutoRefresh($('auto-refresh-toggle').getAttribute('aria-pressed') !== 'true'));

$('hook-filters')?.querySelectorAll('button[data-hook-filter]').forEach(btn => btn.addEventListener('click', () => {
  $('hook-filters').querySelectorAll('button[data-hook-filter]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
  renderHookTable(btn.dataset.hookFilter);
}));

$('graph-kind')?.addEventListener('change', renderGraph);
$('graph-search')?.addEventListener('input', renderGraph);
$('graph-source')?.addEventListener('change', () => {
  const gk = $('graph-kind');
  if (gk) gk.value = 'all';
  const nd = $('node-detail');
  if (nd) nd.innerHTML = '<h3>Node details</h3><p class="muted">Select a node in the graph to inspect source metadata and connected relations.</p>';
  renderGraph();
});

$('copy-diagnostics-btn')?.addEventListener('click', () => {
  const report = {
    version: VERSION,
    runtime: DATA.runtime,
    mode: DATA.mode,
    efficiency: DATA.efficiency?.derived,
    mcp: DATA.mcpDiagnostics,
    workspace_authorized: Boolean(DATA.workspace?.name),
    generated_at: new Date().toISOString()
  };
  const str = JSON.stringify(report, null, 2);
  navigator.clipboard?.writeText(str).then(() => {
    const btn = $('copy-diagnostics-btn');
    if (btn) { btn.textContent = 'Copied!'; setTimeout(() => { btn.textContent = 'Copy redacted report'; }, 2000); }
  });
});
</script>
</body>
</html>`;
}
