export const STATUS_APP_URI = 'ui://pilah/status.html';
export const STATUS_APP_MIME = 'text/html;profile=mcp-app';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStatusSnapshot({
  runtime = null,
  workspaceAuthorized = false,
  mode = 'always-on',
  impact = null,
  verification = null,
  contextStatus = 'Ready',
} = {}) {
  const hasRuntime = Boolean(runtime && typeof runtime === 'object' && runtime.state);
  const isStale = Boolean(runtime?.is_stale);
  const state = hasRuntime ? runtime.state : (mode === 'off' ? 'Disabled' : 'Unknown');
  const activity = runtime?.activity || (state === 'Idle' ? 'Awaiting task' : (state === 'Unknown' ? 'No observed runtime state' : ''));
  const complexity = runtime?.complexity || 'Unknown';
  const durationMs = Number.isFinite(runtime?.duration_ms) ? runtime.duration_ms : null;
  const error = runtime?.error || null;
  const snapshotStatus = !hasRuntime
    ? 'Unavailable'
    : (isStale ? 'Stale snapshot (>5m inactivity)' : 'Refreshed snapshot');
  return {
    state,
    runtime: state === 'Disabled' ? 'Disabled' : (state === 'Unknown' ? 'Unavailable' : (state === 'Error' || state === 'Degraded' || isStale ? 'Degraded' : 'Active')),
    snapshot_status: snapshotStatus,
    is_stale: isStale,
    activity,
    complexity,
    workspace: workspaceAuthorized ? 'Authorized' : 'Unauthorized',
    context: contextStatus,
    impact: impact ?? 'On demand',
    verification: verification ?? 'Pending',
    duration_ms: durationMs,
    error,
    updated_at: runtime?.updated_at || null,
  };
}

export function renderStatusAppHtml(snapshot = {}) {
  const s = buildStatusSnapshot({
    runtime: snapshot.state ? {
      state: snapshot.state,
      activity: snapshot.activity || '',
      complexity: snapshot.complexity || 'Unknown',
      duration_ms: snapshot.duration_ms ?? null,
      error: snapshot.error || null,
      updated_at: snapshot.updated_at || null,
      is_stale: Boolean(snapshot.is_stale),
    } : null,
    workspaceAuthorized: snapshot.workspace === 'Authorized',
    impact: snapshot.impact ?? 'On demand',
    verification: snapshot.verification ?? 'Pending',
    contextStatus: snapshot.context || 'Ready',
  });

  const badge = String(s.state || 'Unknown').toUpperCase();
  const durationText = s.duration_ms != null ? `${s.duration_ms}ms` : '—';
  const updatedText = s.updated_at || '—';
  const tone = s.state === 'Error' || s.state === 'Degraded' || s.is_stale
    ? 'danger'
    : (s.state === 'Unknown' || s.state === 'Disabled' ? 'muted' : 'ok');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';"><title>PILAH Status</title><style>
:root{color-scheme:light dark;--bg:var(--color-background-primary,#fff);--bg2:var(--color-background-secondary,#f8fafc);--fg:var(--color-text-primary,#0f172a);--m:var(--color-text-secondary,#64748b);--b:var(--color-border-primary,#e2e8f0);--ob:var(--color-background-success,#dcfce7);--of:var(--color-text-success,#166534);--eb:var(--color-background-danger,#fee2e2);--ef:var(--color-text-danger,#991b1b);--f:var(--font-sans,ui-sans-serif,system-ui,-apple-system,sans-serif)}
@media(prefers-color-scheme:dark){:root{--bg:var(--color-background-primary,#0f172a);--bg2:var(--color-background-secondary,#1e293b);--fg:var(--color-text-primary,#f1f5f9);--m:var(--color-text-secondary,#94a3b8);--b:var(--color-border-primary,#334155);--ob:var(--color-background-success,#052e16);--of:var(--color-text-success,#86efac);--eb:var(--color-background-danger,#450a0a);--ef:var(--color-text-danger,#fca5a5)}}
*{box-sizing:border-box}body{margin:0;padding:8px;font:12px/1.4 var(--f);background:transparent;color:var(--fg)}
.c{background:var(--bg);border:1px solid var(--b);border-radius:10px;padding:10px 12px;max-width:560px}
.h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
.t{display:flex;align-items:center;gap:7px;font-weight:600;letter-spacing:.02em}
.d{width:8px;height:8px;border-radius:99px;background:var(--m);flex:none}.d[data-t="ok"]{background:var(--of)}.d[data-t="danger"]{background:var(--ef)}
.a{display:flex;align-items:center;gap:6px}
.p{background:var(--bg2);border:1px solid var(--b);border-radius:99px;padding:2px 8px;font-size:11px;font-weight:500;color:var(--m)}
.p[data-t="ok"]{background:var(--ob);color:var(--of);border-color:transparent}.p[data-t="danger"]{background:var(--eb);color:var(--ef);border-color:transparent}
.btn{background:var(--bg2);color:var(--fg);border:1px solid var(--b);border-radius:6px;padding:2px 8px;font:500 11px/1.4 var(--f);cursor:pointer}.btn:hover{filter:brightness(.96)}.btn:disabled{opacity:.5;cursor:default}
.act{margin:0 0 8px;padding:6px 8px;background:var(--bg2);border-radius:6px;word-break:break-word}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:6px;margin-bottom:8px}
.x{background:var(--bg2);border:1px solid var(--b);border-radius:6px;padding:5px 8px}
.k{font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--m)}
.v{font:500 11.5px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--fg);word-break:break-word}
details{border-top:1px solid var(--b);padding-top:6px;font-size:11px;color:var(--m)}summary{cursor:pointer;user-select:none;font-weight:500}
dl{display:grid;grid-template-columns:88px 1fr;gap:3px 8px;margin:6px 0 0}dd{margin:0}
.err{margin-top:8px;padding:6px 8px;border-radius:6px;background:var(--eb);color:var(--ef);font-size:11px}
</style></head><body>
<div class="c" id="r" role="status" aria-live="polite">
<div class="h"><div class="t"><span class="d" id="p-dot" data-t="${tone}"></span><span id="p-title">PILAH · ${esc(badge)}</span></div><div class="a"><span class="p" id="p-runtime" data-t="${tone}">${esc(s.runtime)}</span><button class="btn" id="p-refresh" type="button" hidden>Refresh</button></div></div>
<p class="act" id="p-activity">${esc(s.activity || 'Awaiting task')}</p>
<div class="g"><div class="x"><div class="k">Complexity</div><div class="v" id="p-complexity">${esc(s.complexity)}</div></div><div class="x"><div class="k">Workspace</div><div class="v" id="p-workspace">${esc(s.workspace)}</div></div><div class="x"><div class="k">Context</div><div class="v" id="p-context">${esc(s.context)}</div></div><div class="x"><div class="k">Impact</div><div class="v" id="p-impact">${esc(s.impact)}</div></div></div>
<details><summary>Runtime details</summary><dl><dt>Verification</dt><dd class="v" id="p-verify">${esc(s.verification)}</dd><dt>Duration</dt><dd class="v" id="p-duration">${esc(durationText)}</dd><dt>Snapshot</dt><dd class="v" id="p-snapshot">${esc(s.snapshot_status)}</dd><dt>Updated</dt><dd class="v" id="p-updated">${esc(updatedText)}</dd></dl></details>
${s.error ? `<div class="err" id="p-error">${esc(s.error)}</div>` : '<div class="err" id="p-error" hidden></div>'}
</div><script>
(function(){var id=1,ii,ri,ws,$=function(x){return document.getElementById(x)},post=function(m){try{window.parent.postMessage(m,'*')}catch{}},set=function(k,v){var e=$(k);if(e&&v!=null)e.textContent=String(v)},sz=function(){var e=$('r');if(e)post({jsonrpc:'2.0',method:'ui/notifications/size-changed',params:{width:Math.ceil(e.offsetWidth+16),height:Math.ceil(e.offsetHeight+16)}})},ctx=function(c){if(!c||typeof c!=='object')return;if(c.theme==='light'||c.theme==='dark')document.documentElement.style.colorScheme=c.theme;var vs=c.styles&&c.styles.variables;if(vs&&typeof vs==='object')for(var k in vs)if(Object.hasOwn(vs,k)&&k.startsWith('--'))document.documentElement.style.setProperty(k,String(vs[k]))},ren=function(s){if(!s||typeof s!=='object')return;var st=String(s.state||'Unknown'),tn=(st==='Error'||st==='Degraded'||s.is_stale)?'danger':((st==='Unknown'||st==='Disabled')?'muted':'ok');set('p-title','PILAH · '+st.toUpperCase());set('p-runtime',s.runtime);$('p-dot').dataset.t=tn;$('p-runtime').dataset.t=tn;set('p-activity',s.activity||'Awaiting task');set('p-complexity',s.complexity);set('p-workspace',s.workspace);set('p-context',s.context);set('p-impact',s.impact);set('p-verify',s.verification);if(typeof s.duration_ms==='number')set('p-duration',s.duration_ms+'ms');set('p-snapshot',s.snapshot_status);if(s.updated_at)set('p-updated',s.updated_at);var er=$('p-error');er.textContent=s.error?String(s.error):'';er.hidden=!s.error;sz()},b=$('p-refresh');b.addEventListener('click',function(){if(!ws)return;b.disabled=true;b.textContent='Refreshing…';ri=id++;post({jsonrpc:'2.0',id:ri,method:'tools/call',params:{name:'pilah_context',arguments:{workspace:ws,action:'inspect'}}})});window.addEventListener('message',function(ev){if(ev.source!==window.parent)return;var d=ev&&ev.data;if(!d||typeof d!=='object'||d.jsonrpc!=='2.0')return;if(d.id===ii&&d.result){ctx(d.result.hostContext);post({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}});sz();return}if(d.id===ri){b.disabled=false;b.textContent='Refresh';if(d.result&&d.result.structuredContent)ren(d.result.structuredContent);else if(d.error){var er=$('p-error');er.textContent=String(d.error.message||'Refresh failed');er.hidden=false;sz()}return}if(d.method==='ping'&&d.id!=null){post({jsonrpc:'2.0',id:d.id,result:{}});return}if(d.method==='ui/notifications/host-context-changed'){ctx(d.params);return}if(d.method==='ui/notifications/tool-input'){var a=d.params&&d.params.arguments;if(a&&typeof a.workspace==='string'){ws=a.workspace;b.hidden=false}set('p-activity','Running PILAH tool…');sz();return}if(d.method==='ui/notifications/tool-result'){var sc=d.params&&d.params.structuredContent;if(sc)ren(sc)}});if(typeof ResizeObserver==='function')new ResizeObserver(sz).observe($('r'));ii=id++;post({jsonrpc:'2.0',id:ii,method:'ui/initialize',params:{protocolVersion:'2026-01-26',appInfo:{name:'PILAH',version:'1.4.1'},appCapabilities:{}}})})();
</script></body></html>`;
}
