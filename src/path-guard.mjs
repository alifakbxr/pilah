import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

// Opt-in diagnostics intentionally contain only stable error classes/codes, never paths,
// raw messages, credentials, or stdout (which would corrupt MCP JSON-RPC framing).
export function debugLog(scope, error) {
  if (process.env.PILAH_DEBUG !== '1') return;
  const label = String(scope).replace(/[^a-z0-9_-]/gi, '').slice(0, 48);
  const code = String(error?.code || error?.name || 'unknown').replace(/[^a-z0-9_-]/gi, '').slice(0, 48);
  process.stderr.write('[PILAH debug] ' + label + ': ' + code + '\n');
}

export function getHomeDir() {
  if (process.env.HOME && process.env.HOME.trim()) return process.env.HOME;
  if (process.env.USERPROFILE && process.env.USERPROFILE.trim()) return process.env.USERPROFILE;
  return os.homedir();
}

// Bounded, descriptor-pinned metadata reader. Never follows a leaf symlink;
// checks user-owned parent components when reading trusted configuration.
export function readSafeBytesFile(filename, { maxBytes = 128 * 1024, checkParentDir = false, requirePrivateMode = false } = {}) {
  let fd = null;
  try {
    if (typeof filename !== 'string' || !Number.isSafeInteger(maxBytes) || maxBytes < 1) return { ok: false, reason: 'invalid_path_or_limit' };
    const target = path.resolve(filename);
    if (checkParentDir) {
      const home = path.resolve(getHomeDir()), rel = path.relative(home, path.dirname(target));
      if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return { ok: false, reason: 'outside_home' };
      let cursor = home;
      for (const seg of rel.split(path.sep).filter(Boolean)) {
        cursor = path.join(cursor, seg);
        const st = fs.lstatSync(cursor);
        if (st.isSymbolicLink() || !st.isDirectory()) return { ok: false, reason: 'symlink_parent' };
      }
    }
    const before = fs.lstatSync(target);
    if (before.isSymbolicLink() || !before.isFile()) return { ok: false, reason: 'unsafe_type' };
    if (before.size > maxBytes) return { ok: false, reason: 'too_large' };
    if (requirePrivateMode && process.platform !== 'win32' && (before.mode & 0o022) !== 0)
      return { ok: false, reason: 'unsafe_mode' };
    fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > maxBytes) return { ok: false, reason: 'too_large_or_unsafe' };
    if (st.dev !== before.dev || st.ino !== before.ino) return { ok: false, reason: 'changed_during_read' };
    if (requirePrivateMode && process.platform !== 'win32' && (st.mode & 0o022) !== 0)
      return { ok: false, reason: 'unsafe_mode' };
    // A same-user writer can grow a file after fstat. Never use unbounded
    // readFileSync(fd): read at most maxBytes+1 even during concurrent writes.
    const chunks = []; let total = 0;
    while (total <= maxBytes) {
      const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, maxBytes + 1 - total));
      const length = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (length === 0) break;
      chunks.push(chunk.subarray(0, length)); total += length;
    }
    if (total > maxBytes) return { ok: false, reason: 'too_large' };
    const after = fs.fstatSync(fd);
    if (after.size !== st.size || after.mtimeMs !== st.mtimeMs || after.ctimeMs !== st.ctimeMs)
      return { ok: false, reason: 'changed_during_read' };
    return { ok: true, bytes: Buffer.concat(chunks, total), stat: { size: after.size, mtimeMs: after.mtimeMs, ctimeMs: after.ctimeMs } };
  } catch (error) {
    return { ok: false, reason: error?.code === 'ENOENT' ? 'missing' : error?.code === 'ELOOP' ? 'symlink' : 'unreadable' };
  } finally { if (fd !== null) try { fs.closeSync(fd); } catch {} }
}

export function readSafeJsonFile(filename, options = {}) {
  const read = readSafeBytesFile(filename, options);
  if (!read.ok) return read;
  try {
    const value = JSON.parse(read.bytes.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return { ok: false, reason: 'invalid_json' };
    return { ok: true, value, bytes: read.bytes };
  } catch { return { ok: false, reason: 'invalid_json' }; }
}

export const MAX_INDEX_FILES = 9000;
export const MAX_SOURCE_BYTES = 160 * 1024;
export const MAX_ARTIFACT_BYTES = 500 * 1024;

const BLOCKED_PARTS = new Set(['.git', 'node_modules', 'vendor', '.next', '.nuxt', '.svelte-kit', '.turbo', '.parcel-cache', '.dart_tool', '.gradle', 'target', 'dist', 'build', 'coverage', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.idea', '.vscode', '.verifykit', '.a2a', '.cache', '.terraform', '.pnpm-store', '.gitlab', '.ssh', '.aws', '.kube', '.gnupg', '.docker', '.azure', '.gcloud', '.config', '.gemini', '.claude', '.cursor']);
const SENSITIVE = /(^|\/)(\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|id_rsa|id_ed25519|id_ecdsa|id_dsa|\.htpasswd|\.pgpass|\.my\.cnf|\.vault-token|\.git-credentials|.*service[-_]account.*\.json|.*\.jks|.*\.keystore|.*\.kdbx|.*\.pem|.*\.key|.*\.p12|.*\.pfx|secrets?(?:\..*)?|credentials?(?:\..*)?|.*\.sqlite(?:-wal|-shm)?|.*\.db|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|composer\.lock|Cargo\.lock|poetry\.lock|Gemfile\.lock|npm-shrinkwrap\.json)$/i;
const IGNORED_SUBPATHS = /(^|\/)storage\/logs(\/|$)/i;

export const isSafeRelative = (rel) => typeof rel === 'string' && rel.length > 0 && rel.length <= 500 && !rel.includes('\0') && !path.isAbsolute(rel) && !/^[A-Za-z]:/.test(rel) && !rel.startsWith('\\\\') && !rel.split(/[\\/]/).some(p => p === '..') && !rel.startsWith('~');

export const shouldIgnore = (rel) => {
  const norm = String(rel || '').replaceAll('\\', '/');
  return norm.split('/').some(p => BLOCKED_PARTS.has(p))
    || SENSITIVE.test(norm)
    || IGNORED_SUBPATHS.test(norm)
    || /\.(?:min\.(?:js|css)|map|lock|tsbuildinfo|png|jpe?g|gif|webp|pdf|zip|tar|gz|mp4|mp3|woff2?|ttf|exe|dll|so|dylib)$/i.test(norm);
};

export const normalizeWorkspace = input => {
  if (!input || typeof input !== 'string') throw new Error('workspace must be an absolute directory path');
  const full = path.resolve(input);
  if (!path.isAbsolute(input)) throw new Error('workspace must be an absolute directory path');
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) throw new Error('workspace does not exist');
  return fs.realpathSync(full);
};

export function realpathIfExists(p) {
  try {
    if (fs.existsSync(p)) return fs.realpathSync(p);
  } catch {}
  return path.resolve(p);
}

// Normalize only documented macOS /private aliases (never arbitrary paths)
// and the default case-insensitive OS families before comparing boundaries.
function normalizedComparablePath(input) {
  let resolved = path.resolve(input);
  if (process.platform === 'darwin')
    resolved = resolved.replace(/^\/private(?=\/(?:var|tmp|etc)(?:\/|$))/, '');
  return process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved;
}

export function isSamePath(a, b) {
  return typeof a === 'string' && a.length > 0 && typeof b === 'string' && b.length > 0 &&
    normalizedComparablePath(a) === normalizedComparablePath(b);
}

export function isSameOrDescendantPath(parent, child) {
  if (typeof parent !== 'string' || !parent || typeof child !== 'string' || !child) return false;
  const p = normalizedComparablePath(parent), c = normalizedComparablePath(child);
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
}

let cachedProtectedRootsKey = null;
let cachedProtectedRootsSet = null;

export function getProtectedRoots() {
  const homeRaw = getHomeDir();
  const tmpRaw = os.tmpdir();
  const cacheKey = `${homeRaw}|${tmpRaw}`;
  if (cachedProtectedRootsKey === cacheKey && cachedProtectedRootsSet) {
    return cachedProtectedRootsSet;
  }
  const home = realpathIfExists(homeRaw);
  const tmp = realpathIfExists(tmpRaw);
  const candidates = [
    path.parse(home).root,
    home,
    path.join(home, 'Documents'),
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    path.join(home, 'Music'),
    path.join(home, 'Pictures'),
    path.join(home, 'Videos'),
    path.join(home, '.config'),
    path.join(home, '.gemini'),
    path.join(home, '.gemini', 'config'),
    path.join(home, '.gemini', 'antigravity'),
    path.join(home, '.ssh'),
    path.join(home, '.aws'),
    path.join(home, '.gnupg'),
    path.resolve(tmpRaw),
    tmp,
  ];
  const roots = new Set();
  for (const c of candidates) {
    roots.add(path.resolve(c));
    roots.add(realpathIfExists(c));
  }
  cachedProtectedRootsKey = cacheKey;
  cachedProtectedRootsSet = roots;
  return roots;
}

export function isProtectedRoot(ws) {
  if (!ws || typeof ws !== 'string') return true;
  const canonical = realpathIfExists(ws);
  const home = realpathIfExists(getHomeDir());
  if (canonical === path.parse(canonical).root) return true;
  if (process.platform === 'win32') {
    const cLower = canonical.toLowerCase();
    const hLower = home.toLowerCase();
    if (cLower === path.parse(cLower).root.toLowerCase()) return true;
    if (cLower === hLower || hLower.startsWith(cLower.endsWith(path.sep) ? cLower : cLower + path.sep)) return true;
  } else {
    if (canonical === home || home.startsWith(canonical.endsWith(path.sep) ? canonical : canonical + path.sep)) return true;
  }
  // Deny descendants of credential/application state directories, not just
  // the directory itself. Ordinary projects in Documents remain permitted.
  if (isSameOrDescendantPath(home, canonical)) {
    for (const sensitive of ['.ssh', '.aws', '.gnupg', '.config', '.gemini', '.docker', '.azure', '.gcloud']) {
      const target = realpathIfExists(path.join(home, sensitive));
      if (isSameOrDescendantPath(target, canonical)) return true;
    }
  }
  const protRoots = getProtectedRoots();
  if (protRoots.has(canonical)) return true;
  if (process.platform === 'win32' || process.platform === 'darwin') {
    const cLower = canonical.toLowerCase();
    for (const pr of protRoots) {
      if (pr.toLowerCase() === cLower) return true;
    }
  }
  return false;
}

export function safeFile(root, rel, { mustExist = true } = {}) {
  if (!isSafeRelative(rel) || shouldIgnore(rel)) throw new Error('Blocked unsafe or sensitive file path');
  const full = path.resolve(root, rel);
  if (full === root || !full.startsWith(root + path.sep)) throw new Error('Path escapes workspace');
  if (mustExist) {
    const segments = path.relative(root, full).split(path.sep); let cursor = root;
    for (const segment of segments) { cursor = path.join(cursor, segment); const st = fs.lstatSync(cursor); if (st.isSymbolicLink()) throw new Error('Symlink access denied'); }
    if (!fs.statSync(full).isFile()) throw new Error('Not a regular file');
  }
  return full;
}

export const CANDIDATE_ARTIFACTS = Object.freeze([
  'report.xml',
  'junit.xml',
  'test-results.xml',
  'test-report.xml',
  'junit-report.xml',
  'tests.tap',
  'test.tap',
  'report.tap',
  'test-results.json',
  'pilah-test-report.json',
  'test-results/junit.xml',
  'test-results/test-results.xml',
  'coverage/junit.xml',
  'reports/junit.xml',
  'reports/test-results.xml',
  'build/test-results/test/TESTS-TestSuites.xml'
]);

export function cleanError(error) {
  return String(error?.message || error).replace(/[\r\n\t]/g, ' ').slice(0, 400);
}

/**
 * The refresh RPC carries an Antigravity CSRF token. Never send it to a
 * non-loopback endpoint supplied through process environment variables.
 */
export function localAntigravityRpcUrl(address) {
  if (typeof address !== 'string' || address.length > 100) throw new Error('Invalid local language server address');
  const match = /^(127\.0\.0\.1|localhost|\[::1\]):([0-9]{1,5})$/i.exec(address);
  const port = match ? Number(match[2]) : 0;
  if (!match || port < 1 || port > 65535) throw new Error('Language server must use a loopback host and valid port');
  return 'http://' + match[1] + ':' + port + '/exa.language_server_pb.LanguageServerService/RefreshMcpServers';
}
