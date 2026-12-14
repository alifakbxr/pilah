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

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<title>PILAH Status</title>
<style>
:root{color-scheme:light dark;--bg:var(--color-background-primary,#fff);--fg:var(--color-text-primary,#111827);--muted:var(--color-text-secondary,#6b7280);--border:var(--color-border-primary,#e5e7eb);--pill:#f3f4f6}
@media (prefers-color-scheme:dark){:root{--bg:var(--color-background-primary,#111827);--fg:var(--color-text-primary,#f3f4f6);--muted:var(--color-text-secondary,#9ca3af);--border:var(--color-border-primary,#374151);--pill:#1f2937}}
*{box-sizing:border-box}body{margin:0;padding:10px 12px;font:12px/1.45 ui-sans-serif,system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--fg)}
.card{border:1px solid var(--border);border-radius:8px;padding:10px 12px;max-width:520px}
.hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:600;letter-spacing:.02em}
.pill{background:var(--pill);border:1px solid var(--border);border-radius:999px;padding:1px 8px;font-size:11px;color:var(--muted)}
.grid{display:grid;grid-template-columns:110px 1fr;gap:3px 10px;margin:0}
.k{color:var(--muted)}.v{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-word}
.err{margin-top:8px;padding-top:6px;border-top:1px solid var(--border);color:#dc2626;font-size:11px}
</style>
</head>
<body>
<div class="card" role="status" aria-live="polite">
  <div class="hdr"><span id="p-title">PILAH · ${esc(badge)}</span><span class="pill" id="p-runtime">${esc(s.runtime)}</span></div>
  <dl class="grid">
    <dt class="k">Task</dt><dd class="v" id="p-activity">${esc(s.activity || 'Awaiting task')}</dd>
    <dt class="k">Complexity</dt><dd class="v" id="p-complexity">${esc(s.complexity)}</dd>
    <dt class="k">Workspace</dt><dd class="v" id="p-workspace">${esc(s.workspace)}</dd>
    <dt class="k">Context</dt><dd class="v" id="p-context">${esc(s.context)}</dd>
    <dt class="k">Impact</dt><dd class="v" id="p-impact">${esc(s.impact)}</dd>
    <dt class="k">Verification</dt><dd class="v" id="p-verify">${esc(s.verification)}</dd>
    <dt class="k">Duration</dt><dd class="v" id="p-duration">${esc(durationText)}</dd>
    <dt class="k">Snapshot</dt><dd class="v" id="p-snapshot">${esc(s.snapshot_status)}</dd>
    <dt class="k">Updated</dt><dd class="v" id="p-updated">${esc(updatedText)}</dd>
  </dl>
  ${s.error ? `<div class="err" id="p-error">${esc(s.error)}</div>` : '<div class="err" id="p-error" hidden></div>'}
</div>
<script>
window.addEventListener('message',function(ev){
  var d=ev&&ev.data;if(!d||typeof d!=='object')return;
  var sc=(d.params&&d.params.structuredContent)||d.structuredContent;
  if(!sc||typeof sc!=='object')return;
  var set=function(id,val){var el=document.getElementById(id);if(el&&val!=null)el.textContent=String(val);};
  if(sc.state)set('p-title','PILAH · '+String(sc.state).toUpperCase());
  set('p-runtime',sc.runtime);
  set('p-activity',sc.activity);
  set('p-complexity',sc.complexity);
  set('p-workspace',sc.workspace);
  set('p-context',sc.context);
  set('p-impact',sc.impact);
  set('p-verify',sc.verification);
  if(typeof sc.duration_ms==='number')set('p-duration',sc.duration_ms+'ms');
  set('p-snapshot',sc.snapshot_status);
  if(sc.updated_at)set('p-updated',sc.updated_at);
  var errEl=document.getElementById('p-error');
  if(errEl){if(sc.error){errEl.textContent=String(sc.error);errEl.hidden=false;}else{errEl.textContent='';errEl.hidden=true;}}
});
</script>
</body>
</html>`;
}
