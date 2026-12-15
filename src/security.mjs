import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let cachedSqliteDatabase = null;
function getSqliteDatabase() {
  if (!cachedSqliteDatabase) {
    cachedSqliteDatabase = require('./sqlite-compat.mjs').Database;
  }
  return cachedSqliteDatabase;
}
import {
  debugLog, readSafeBytesFile, readSafeJsonFile, getHomeDir, realpathIfExists,
  normalizeWorkspace, isSamePath, isSameOrDescendantPath,
  isProtectedRoot, shouldIgnore, MAX_ARTIFACT_BYTES
} from './path-guard.mjs';
export * from './path-guard.mjs';

export function legacyDataDirs(){
  const home=getHomeDir();
  const envLegacy=[process.env.A2A_DATA_DIR,process.env.VERIFYKIT_DATA_DIR].filter(value=>typeof value==='string'&&value.trim()).map(value=>path.resolve(value));
  const pluginData=process.env.PLUGIN_DATA?.trim();
  if(pluginData&&(['a2a','verifykit'].includes(path.basename(path.resolve(pluginData)).toLowerCase())||[path.join(home,'.gemini','antigravity','plugin_data','a2a'),path.join(home,'.config','a2a','data'),path.join(home,'.config','verifykit','data')].some(dir=>path.resolve(dir)===path.resolve(pluginData))))envLegacy.push(path.resolve(pluginData));
  return [...envLegacy,
    path.join(home,'.gemini','antigravity','plugin_data','a2a'),
    path.join(home,'.config','a2a','data'),
    path.join(home,'.config','verifykit','data'),
  ];
}
export const dataDir=()=>{
  // Lifecycle hooks and MCP servers do not have a documented shared
  // PLUGIN_DATA environment contract. MCP servers receive PLUGIN_DATA, while
  // hook processes may not. Using it as the default silently split one plugin
  // across two SQLite databases. Keep one process-independent canonical store;
  // an explicit PILAH_DATA_DIR override remains available for controlled setups.
  if(process.env.PILAH_DATA_DIR?.trim())return path.resolve(process.env.PILAH_DATA_DIR);
  return path.join(getHomeDir(),'.config','pilah','data');
};
export const allowlistPath = () => {
  const home = getHomeDir();
  const p = path.join(home, '.config', 'pilah', 'allowed-workspaces.json');
  if(fs.existsSync(p))return p;
  for(const legacy of [path.join(home,'.config','a2a','allowed-workspaces.json'),path.join(home,'.config','verifykit','allowed-workspaces.json')])if(fs.existsSync(legacy))return legacy;
  return p;
};
export const settingsPath = () => {
  const home = getHomeDir();
  const p = path.join(home, '.config', 'pilah', 'settings.json');
  if(fs.existsSync(p))return p;
  for(const legacy of [path.join(home,'.config','a2a','settings.json'),path.join(home,'.config','verifykit','settings.json')])if(fs.existsSync(legacy))return legacy;
  return p;
};

function readSettings() {
  const read=readSafeJsonFile(settingsPath(),{maxBytes:64*1024,checkParentDir:true});
  if(!read.ok){if(read.reason!=='missing')debugLog('settings_read',read.reason);return {}}
  const value=read.value;
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
}

function writeSettings(patch) {
  const target = path.join(getHomeDir(), '.config', 'pilah', 'settings.json');
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const data = { ...readSettings(), ...patch, updatedAt: new Date().toISOString() };
  // Atomic replacement, unlike O_TRUNC, keeps a complete previous settings
  // file if a process is interrupted midway through a write.
  const temp=target+'.'+process.pid+'.'+crypto.randomUUID()+'.tmp';
  const flags=fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0);
  let fd=null;
  try{
    fd=fs.openSync(temp,flags,0o600);
    fs.writeFileSync(fd,JSON.stringify(data,null,2)+'\n');
    fs.closeSync(fd);fd=null;
    fs.renameSync(temp,target);
  }finally{
    if(fd!==null)fs.closeSync(fd);
    try{fs.unlinkSync(temp)}catch{}
  }
  return data;
}

export function getPilahMode() {
  const envMode = process.env.PILAH_MODE;
  if (envMode === 'always-on' || envMode === 'on-demand') return envMode;
  const data = readSettings();
  // 1.5.0 mode contract: lifecycle observation always runs regardless of mode.
  // Mode only gates the short SessionStart policy injection. An explicit,
  // valid user choice (including a legacy 'on-demand') is preserved; missing,
  // invalid or unreadable settings resolve to the 'always-on' default.
  if (data.mode === 'always-on' || data.mode === 'on-demand') return data.mode;
  return 'always-on';
}

export function getCompactMode() {
  const data = readSettings();
  if (typeof data.compact === 'boolean') return data.compact;
  if (data.compact === 'on' || data.compact === 'enabled' || data.compact === 'true') return true;
  // New installs default to bounded responses. Explicit compact off is honored.
  return true;
}

// Full-content Antigravity brain artifact retention is sensitive: default OFF.
// Manual snapshot_artifact calls remain explicit and unaffected.
export function getArtifactAutoSnapshotMode(){
  return readSettings().artifact_auto_snapshot===true;
}
export function setArtifactAutoSnapshotMode(value){
  if(value!==true&&value!==false&&value!=='on'&&value!=='off')throw new Error('Expected auto-snapshot on or off');
  const enabled=value===true||value==='on';
  writeSettings({artifact_auto_snapshot:enabled});
  return enabled;
}

export function getAutoFilterMode(){
  return readSettings().auto_filter===true;
}
export function setAutoFilterMode(val){
  let boolVal;
  if(val==='toggle')boolVal=!getAutoFilterMode();
  else if(val===true||val==='on'||val==='enable'||val==='enabled'||val==='true')boolVal=true;
  else if(val===false||val==='off'||val==='disable'||val==='disabled'||val==='false')boolVal=false;
  else throw new Error('Invalid autofilter setting. Expected "on", "off", or "toggle"');
  writeSettings({auto_filter:boolVal});
  return boolVal;
}

export function setCompactMode(val) {
  let boolVal;
  if (val === 'toggle') {
    boolVal = !getCompactMode();
  } else if (val === true || val === 'on' || val === 'enable' || val === 'enabled' || val === 'true') {
    boolVal = true;
  } else if (val === false || val === 'off' || val === 'disable' || val === 'disabled' || val === 'false') {
    boolVal = false;
  } else {
    throw new Error('Invalid compact setting. Expected "on", "off", or "toggle"');
  }
  writeSettings({ compact: boolVal });
  return boolVal;
}

export function setPilahMode(mode) {
  if (mode !== 'always-on' && mode !== 'on-demand') {
    throw new Error('Invalid mode. Expected "always-on" or "on-demand"');
  }
  writeSettings({ mode });
  return mode;
}

const VALID_AUTO_TRUST = new Set(['antigravity-trust', 'active-only', 'project-markers', 'off']);
export function getAutoTrustMode() {
  const data = readSettings();
  if (VALID_AUTO_TRUST.has(data.autoTrust)) return data.autoTrust;
  return 'antigravity-trust';
}
export function setAutoTrustMode(mode) {
  if (!VALID_AUTO_TRUST.has(mode)) {
    throw new Error('Invalid autoTrust mode. Expected "antigravity-trust", "active-only", "project-markers", or "off"');
  }
  writeSettings({ autoTrust: mode });
  invalidateWorkspaceCache();
  return mode;
}

const PROJECT_MARKERS = [
  '.git', 'package.json', 'composer.json', 'pyproject.toml', 'go.mod', 'Cargo.toml',
  'pubspec.yaml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Package.swift',
  'project.godot', 'CMakeLists.txt', 'Makefile'
];

function hasProjectMarker(dir) {
  try {
    for (const m of PROJECT_MARKERS) {
      if (fs.existsSync(path.join(dir, m))) return true;
    }
    const entries = fs.readdirSync(dir);
    return entries.some(e => /\.(?:sln|csproj)$/i.test(e));
  } catch {
    return false;
  }
}

function parseJsonc(raw) {
  try { return JSON.parse(raw); } catch {}
  let out = '', i = 0, inStr = false, esc = false;
  while (i < raw.length) {
    const ch = raw[i];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      i++;
      continue;
    }
    if (ch === '"') { inStr = true; out += ch; i++; continue; }
    if (ch === '/' && raw[i + 1] === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  out = out.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(out);
}

function extractWorkspaceFolderPaths(wsFilePath) {
  const results = [];
  try {
    const bytes=readSafeBytesFile(wsFilePath,{maxBytes:128*1024});
    if(!bytes.ok)return results;
    const data = parseJsonc(bytes.bytes.toString('utf8'));
    const folders = Array.isArray(data?.folders) ? data.folders : [];
    const baseDir = path.dirname(wsFilePath);
    for (const f of folders) {
      if (!f || typeof f !== 'object') continue;
      if (typeof f.uri === 'string' && f.uri.startsWith('file://')) {
        try { results.push(fileURLToPath(f.uri)); } catch {}
      } else if (typeof f.path === 'string' && f.path.trim()) {
        results.push(path.resolve(baseDir, f.path));
      }
    }
  } catch {}
  return results;
}

const WORKSPACE_CACHE_TTL_MS = 10_000;
let workspaceCache = null;

export function invalidateWorkspaceCache() {
  workspaceCache = null;
}

export function loadAntigravityWorkspaces({ bypassCache = false } = {}) {
  const autoTrust = getAutoTrustMode();
  if (autoTrust === 'off') return [];

  const home = getHomeDir();
  // The active SessionStart record is a cache input in active-only mode.
  // A workspace switch must invalidate permissions without waiting for TTL.
  let activeVersion='';
  if(autoTrust==='active-only'){
    try{
      const stat=fs.lstatSync(path.join(dataDir(),'active-session.json'));
      activeVersion=stat.isFile()&&!stat.isSymbolicLink()?`${stat.mtimeMs}:${stat.size}`:'unsafe';
    }catch{activeVersion='missing'}
  }
  const cacheKey = `${home}|${autoTrust}|${settingsPath()}|${activeVersion}`;
  const now = Date.now();
  if (!bypassCache && workspaceCache && workspaceCache.key === cacheKey && (now - workspaceCache.ts) < WORKSPACE_CACHE_TTL_MS) {
    return workspaceCache.dirs;
  }

  const dirs = new Set();
  const visitedWorkspaces=new Set();
  const addPath = (rawPath, { requireMarker = true, depth = 0 } = {}) => {
    if(depth>1)return;
    if (!rawPath || typeof rawPath !== 'string') return;
    if (rawPath.endsWith('.code-workspace') || path.basename(rawPath) === 'workspace.json') {
      const absolute=path.resolve(rawPath);
      if(visitedWorkspaces.has(absolute))return;
      visitedWorkspaces.add(absolute);
      for(const folder of extractWorkspaceFolderPaths(absolute)){
        addPath(folder,{requireMarker,depth:depth+1});
      }
      return;
    }
    try {
      if (!fs.existsSync(rawPath) || !fs.statSync(rawPath).isDirectory()) return;
      const real = fs.realpathSync(rawPath);
      if (isProtectedRoot(real)) return;
      if (requireMarker && !hasProjectMarker(real)) return;
      dirs.add(real);
    } catch {}
  };

  // 1. Antigravity IDE built-in Workspace Trust (globalStorage/state.vscdb -> content.trust.model.key)
  try {
    const stateCandidates = [
      path.join(home, '.config', 'Antigravity IDE', 'User', 'globalStorage', 'state.vscdb'),
      path.join(home, 'Library', 'Application Support', 'Antigravity IDE', 'User', 'globalStorage', 'state.vscdb'),
      ...(process.env.APPDATA ? [path.join(process.env.APPDATA, 'Antigravity IDE', 'User', 'globalStorage', 'state.vscdb')] : []),
    ];
    for (const dbFile of stateCandidates) {
      // SQLite takes a pathname, so conservatively refuse symlinked/oversized
      // trust stores and user-controlled symlinked parent directories.
      let safeDb=false;
      try{
        const leaf=fs.lstatSync(dbFile);
        if(leaf.isFile()&&!leaf.isSymbolicLink()&&leaf.size<=64*1024*1024){
          const rel=path.relative(path.resolve(home),path.dirname(path.resolve(dbFile)));
          if(rel!=='.'&&rel!==''&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)))continue;
          let dir=path.resolve(home);safeDb=true;
          for(const seg of rel.split(path.sep).filter(Boolean)){
            dir=path.join(dir,seg);
            const st=fs.lstatSync(dir);
            if(!st.isDirectory()||st.isSymbolicLink()){safeDb=false;break}
          }
        }
      }catch{}
      if(!safeDb)continue;
      let db;
      try {
        const Database = getSqliteDatabase();
        db = new Database(dbFile, { readOnly: true });
        const row = db.prepare("SELECT value FROM ItemTable WHERE key='content.trust.model.key'").get();
        if (row?.value) {
          const parsed = JSON.parse(row.value);
          const entries = Array.isArray(parsed?.uriTrustInfo) ? parsed.uriTrustInfo : [];
          for (const entry of entries) {
            if (!entry || entry.trusted !== true || !entry.uri) continue;
            let raw = entry.uri.fsPath || entry.uri.path || null;
            if (!raw && typeof entry.uri.external === 'string' && entry.uri.external.startsWith('file://')) {
              try { raw = fileURLToPath(entry.uri.external); } catch {}
            }
            if (raw) addPath(raw, { requireMarker: false });
          }
        }
      } catch(error) {debugLog('ide_trust_database',error)} finally {
        try { db?.close(); } catch(error) {debugLog('ide_trust_close',error)}
      }
    }
  } catch {}

  // 2. Antigravity CLI & App settings.json (explicit trustedWorkspaces)
  try {
    for (const appDir of ['antigravity-cli', 'antigravity', 'antigravity-ide']) {
      const cliSettings = path.join(home, '.gemini', appDir, 'settings.json');
      const config=readSafeJsonFile(cliSettings,{maxBytes:128*1024,checkParentDir:true});
      if(!config.ok)continue;
      try {
        const trusted = Array.isArray(config.value?.trustedWorkspaces) ? config.value.trustedWorkspaces : [];
        for (const p of trusted) {
          addPath(p, { requireMarker: false });
        }
      } catch {}
    }
  } catch {}

  // Never grant workspace authorization from /proc command-line text.
  // A separate, unrelated user process can spoof "agy --add-dir=<victim>"
  // in its argv. Only IDE/CLI trust state, user allowlist, and narrowly
  // reviewed project records are eligible authorization sources.

  if (autoTrust === 'project-markers') {
    // 4. ~/.gemini/config/projects/*.json (historical projects — require project marker)
    try {
      const projDir = path.join(home, '.gemini', 'config', 'projects');
      if (fs.existsSync(projDir)) {
        for (const f of fs.readdirSync(projDir)) {
          if (!f.endsWith('.json')) continue;
          try {
            const read=readSafeJsonFile(path.join(projDir,f),{maxBytes:128*1024,checkParentDir:true});
            if(!read.ok)continue;
            const resources = read.value?.projectResources?.resources || [];
            for (const res of resources) {
              if (res.folderUri && typeof res.folderUri === 'string' && res.folderUri.startsWith('file://')) {
                try {
                  addPath(fileURLToPath(res.folderUri), { requireMarker: true });
                } catch {}
              }
            }
          } catch {}
        }
      }
    } catch {}

    // 4. ~/.gemini/projects.json (historical projects — require project marker)
    try {
      const pJson = path.join(home, '.gemini', 'projects.json');
      const read=readSafeJsonFile(pJson,{maxBytes:128*1024,checkParentDir:true});
      if(read.ok){
        const content=read.value;
        if (content?.projects && typeof content.projects === 'object') {
          for (const p of Object.keys(content.projects)) {
            addPath(p, { requireMarker: true });
          }
        }
      }
    } catch {}

    // 5. ~/.config/Antigravity IDE/User/workspaceStorage/*/workspace.json (historical IDE storage — require project marker)
    try {
      const wsStorage = path.join(home, '.config', 'Antigravity IDE', 'User', 'workspaceStorage');
      if (fs.existsSync(wsStorage)) {
        for (const d of fs.readdirSync(wsStorage)) {
          const wsFile = path.join(wsStorage, d, 'workspace.json');
          if (fs.existsSync(wsFile)) {
            try {
              const data = JSON.parse(fs.readFileSync(wsFile, 'utf8'));
              const uri = data.folder || data.workspace;
              if (uri && typeof uri === 'string' && uri.startsWith('file://')) {
                try {
                  addPath(fileURLToPath(uri), { requireMarker: true });
                } catch {}
              }
            } catch {}
          }
        }
      }
    } catch {}
  }

  if(autoTrust==='active-only'){
    // Active-only is an intersection of two independent local records:
    // (1) an explicitly trusted Antigravity workspace and
    // (2) the last bounded SessionStart workspace. A hook record by itself
    // can NEVER authorize a new workspace.
    const active=[];
    try{
      const sessionFile=path.join(dataDir(),'active-session.json');
      const metadata=readSafeJsonFile(sessionFile,{maxBytes:128*1024});
      if(metadata.ok){
        const latest=metadata.value.latest;
        const candidates=[...(Array.isArray(latest?.workspacePaths)?latest.workspacePaths.slice(0,32):[]),latest?.cwd];
        for(const candidate of candidates){
          if(typeof candidate!=='string'||!path.isAbsolute(candidate))continue;
          const real=realpathIfExists(candidate);
          if(!fs.existsSync(real)||!fs.statSync(real).isDirectory()||isProtectedRoot(real))continue;
          if([...dirs].some(trusted=>isSameOrDescendantPath(trusted,real)))active.push(real);
        }
      }
    }catch{}
    dirs.clear();
    for(const activeRoot of active)dirs.add(activeRoot);
  }
  const sorted = [...dirs].sort();
  workspaceCache = { key: cacheKey, ts: now, dirs: sorted };
  return sorted;
}

function readWorkspaceGrants(){
  const file=allowlistPath();
  try{
    const read=readSafeJsonFile(file,{maxBytes:128*1024,checkParentDir:true});
    if(!read.ok){
      if(read.reason==='missing')return {allowed:[],revoked:[],valid:true};
      throw Error('Unsafe workspace grants file');
    }
    const data=read.value;
    if(!data||!Array.isArray(data.allowed)||!Array.isArray(data.revoked??[]))throw Error('Malformed workspace grants');
    const validList=xs=>xs.every(x=>typeof x==='string'&&x.length<=1024&&path.isAbsolute(x));
    const revoked=data.revoked??[];
    if(!validList(data.allowed)||!validList(revoked))throw Error('Invalid workspace grants');
    return {allowed:data.allowed,revoked,valid:true};
  }catch(e){
    if(e.code==='ENOENT')return {allowed:[],revoked:[],valid:true};
    // A damaged grants file must never silently reactivate auto-trusted paths.
    return {allowed:[],revoked:[],valid:false};
  }
}
export function loadAllowlist(){return readWorkspaceGrants().allowed}
export function loadRevokedWorkspaces(){return readWorkspaceGrants().revoked}

export function isWorkspaceAuthorized(ws){
  if (isProtectedRoot(ws)) return false;
  const canonical = realpathIfExists(ws);
  const grants=readWorkspaceGrants();
  if(!grants.valid)return false;
  if(grants.revoked.some(p=>isSameOrDescendantPath(p,canonical)||isSameOrDescendantPath(p,ws)))return false;
  const allowed = grants.allowed;
  for (const a of allowed) {
    if (isProtectedRoot(a)) continue;
    if (isSameOrDescendantPath(a, canonical) || isSameOrDescendantPath(a, ws)) {
      return true;
    }
  }
  // Authorization is a security decision: bypass the UI discovery TTL so an
  // IDE Workspace Trust revocation takes effect on the next PILAH request.
  const agWorkspaces = loadAntigravityWorkspaces({bypassCache:true});
  for (const a of agWorkspaces) {
    if (isProtectedRoot(a)) continue;
    if (isSameOrDescendantPath(a, canonical) || isSameOrDescendantPath(a, ws)) {
      return true;
    }
  }
  return false;
}

export function requireAuthorizedWorkspace(input){
  const ws=normalizeWorkspace(input);
  if (isProtectedRoot(ws)) throw new Error('Protected workspace denied; select an ordinary trusted project');
  if (!isWorkspaceAuthorized(ws)) throw new Error('Workspace is not authorized. Run: node scripts/pilah.mjs allow "'+ws+'" (local user approval).');
  return ws;
}
function writeAllowlist(allowed,revoked=[]){
  const target=path.join(getHomeDir(), '.config', 'pilah', 'allowed-workspaces.json');
  const parent=path.dirname(target);fs.mkdirSync(parent,{recursive:true,mode:0o700});
  // A replace prevents partial/truncated grant files on interruption and never
  // follows a symlink at the target pathname.
  const temp=target+'.'+process.pid+'.'+crypto.randomUUID()+'.tmp';
  const flags=fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0);
  let fd=null;
  try{
    fd=fs.openSync(temp,flags,0o600);
    fs.writeFileSync(fd,JSON.stringify({version:1,allowed,revoked},null,2)+'\n');
    fs.closeSync(fd);fd=null;
    fs.renameSync(temp,target);
  }finally{
    if(fd!==null)fs.closeSync(fd);
    try{fs.unlinkSync(temp)}catch{}
  }
}
export function authorizeWorkspace(input) {
  const ws=normalizeWorkspace(input);
  if(isProtectedRoot(ws)) throw new Error('Refusing to authorize a protected root or system directory');
  const current=readWorkspaceGrants();
  if(!current.valid)throw new Error('Workspace grants file is invalid; repair it before allowing access');
  const allowed=[...new Set([...current.allowed,ws])].sort();
  const revoked=current.revoked.filter(x=>x!==ws);
  writeAllowlist(allowed,revoked);
  return ws;
}
export function revokeWorkspace(input){
  const ws=normalizeWorkspace(input);
  const current=readWorkspaceGrants();
  if(!current.valid)throw new Error('Workspace grants file is invalid; cannot safely revoke access');
  const allowed=current.allowed.filter(x=>x!==ws);
  const revoked=[...new Set([...current.revoked,ws])].sort();
  writeAllowlist(allowed,revoked);
  return allowed;
}

export function safeArtifactPath(workspaceRoot, conversationId, targetPath, { mustExist = true } = {}) {
  if (!targetPath || typeof targetPath !== 'string' || targetPath.includes('\0')) {
    throw new Error('Invalid artifact path');
  }
  const resolved = path.resolve(targetPath);

  let authorizedBoundary = null;
  let trustedBrainArtifact=false;
  if (workspaceRoot) {
    try {
      const authWs = requireAuthorizedWorkspace(workspaceRoot);
      if (isSameOrDescendantPath(authWs, resolved) || isSameOrDescendantPath(workspaceRoot, resolved)) {
        authorizedBoundary = authWs;
      }
    } catch {}
  }
  if (!authorizedBoundary && conversationId && /^[a-zA-Z0-9_\-.]{4,64}$/.test(conversationId)) {
    const brainDir = path.resolve(getHomeDir(), '.gemini', 'antigravity', 'brain', conversationId);
    // Only top-level Markdown artifacts can be read from a conversation brain.
    // Never allow .system_generated or nested internal conversation content.
    if (isSamePath(path.dirname(resolved),brainDir) && path.extname(resolved).toLowerCase()==='.md'
        && !path.basename(resolved).startsWith('.')) {
      // The special brain exception does not rely on workspace approval.
      // Every directory segment below HOME must therefore be a real directory,
      // never a symlink that redirects private reads elsewhere.
      let safeBrain=true;
      let segment=getHomeDir();
      for (const part of ['.gemini','antigravity','brain',conversationId]) {
        segment=path.join(segment,part);
        try {
          const st=fs.lstatSync(segment);
          if(st.isSymbolicLink()||!st.isDirectory()){safeBrain=false;break}
        } catch {safeBrain=false;break}
      }
      if (!safeBrain)throw new Error('Symlink access denied for brain artifact');
      authorizedBoundary = brainDir;
      trustedBrainArtifact=true;
    }
  }
  // No global allowlist fallback: authorization is bound to the *requested* workspace.
  // For hook-driven snapshots (no workspaceRoot), only the session's brain directory is valid.
  if (!authorizedBoundary) {
    throw new Error('Path escapes authorized workspace or brain boundary');
  }

  if (isProtectedRoot(resolved) && !trustedBrainArtifact) {
    throw new Error('Access to protected root denied');
  }

  const base = path.basename(resolved);
  const relativeInsideBoundary=trustedBrainArtifact?path.basename(resolved):path.relative(authorizedBoundary,resolved);
  if (shouldIgnore(relativeInsideBoundary) || /(?:^\.env|\.pem$|\.key$|\.sqlite|\.git$)/i.test(base)) {
    throw new Error('Access to sensitive file denied');
  }

  if (mustExist) {
    if (!fs.existsSync(resolved)) {
      throw new Error('Artifact file does not exist');
    }

    let boundaryForSegments = authorizedBoundary;
    if (process.platform === 'darwin') {
      if (resolved.startsWith('/private/') && !boundaryForSegments.startsWith('/private/')) {
        boundaryForSegments = '/private' + boundaryForSegments;
      } else if (!resolved.startsWith('/private/') && boundaryForSegments.startsWith('/private/')) {
        boundaryForSegments = boundaryForSegments.slice('/private'.length);
      }
    }

    const relFromBoundary = path.relative(boundaryForSegments, resolved);
    const segments = relFromBoundary.split(path.sep);
    let cursor = boundaryForSegments;
    for (const seg of segments) {
      if (!seg || seg === '.') continue;
      cursor = path.join(cursor, seg);
      const st = fs.lstatSync(cursor);
      if (st.isSymbolicLink()) {
        throw new Error('Symlink access denied');
      }
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      throw new Error('Not a regular file');
    }
    if (stat.size > MAX_ARTIFACT_BYTES) {
      throw new Error(`Artifact file exceeds maximum allowed size (${MAX_ARTIFACT_BYTES / 1024} KB)`);
    }
  }

  return resolved;
}
