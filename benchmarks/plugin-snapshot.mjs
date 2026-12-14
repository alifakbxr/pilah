import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

function isUnsafeRoot(target) {
  const resolved = path.resolve(target);
  const parsed = path.parse(resolved).root;
  const home = path.resolve(os.homedir());
  return resolved === parsed || resolved === home || resolved === os.tmpdir();
}

export function computeDirectoryFingerprint(dir) {
  const root = path.resolve(dir);
  const st = fs.lstatSync(root);
  if (!st.isDirectory() || st.isSymbolicLink()) {
    throw new Error(`Unsafe plugin directory (must be real directory): ${root}`);
  }

  const files = [];
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(current, entry.name);
      const lst = fs.lstatSync(full);
      if (lst.isSymbolicLink()) continue;
      if (lst.isDirectory()) {
        walk(full);
      } else if (lst.isFile()) {
        const rel = path.relative(root, full).split(path.sep).join('/');
        files.push({ rel, full });
      }
    }
  }
  walk(root);
  files.sort((a, b) => a.rel.localeCompare(b.rel));

  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(f.rel);
    hash.update('\0');
    hash.update(fs.readFileSync(f.full));
    hash.update('\0');
  }
  return {
    sha256: hash.digest('hex'),
    file_count: files.length
  };
}

function copyTree(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true, mode: 0o700 });
  for (const entry of fs.readdirSync(dstDir)) {
    if (entry === '.git' || entry === 'node_modules') continue;
    fs.rmSync(path.join(dstDir, entry), { recursive: true, force: true });
  }
  const srcRoot = path.resolve(srcDir);
  fs.cpSync(srcRoot, dstDir, {
    recursive: true,
    force: true,
    filter: (item) => {
      if (path.resolve(item) === srcRoot) return true;
      const base = path.basename(item);
      if (base === '.git' || base === 'node_modules') return false;
      try {
        return !fs.lstatSync(item).isSymbolicLink();
      } catch {
        return false;
      }
    }
  });
}

export function snapshotPlugin(pluginDir, backupDir) {
  const src = path.resolve(pluginDir);
  const dst = path.resolve(backupDir);
  if (isUnsafeRoot(src) || isUnsafeRoot(dst)) {
    throw new Error('Refusing to snapshot or target an unsafe root directory');
  }
  if (!fs.existsSync(src)) {
    return { existed: false, source_path: src, backup_path: dst, fingerprint: null };
  }
  const origFp = computeDirectoryFingerprint(src);
  fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
  copyTree(src, dst);
  const backupFp = computeDirectoryFingerprint(dst);
  if (backupFp.sha256 !== origFp.sha256) {
    throw new Error(`Plugin snapshot verification failed: ${origFp.sha256} !== ${backupFp.sha256}`);
  }
  return {
    existed: true,
    source_path: src,
    backup_path: dst,
    fingerprint: origFp
  };
}

export function swapPluginSafely(srcDir, pluginDir) {
  const src = path.resolve(srcDir);
  const dst = path.resolve(pluginDir);
  if (isUnsafeRoot(src) || isUnsafeRoot(dst)) {
    throw new Error('Refusing to swap plugin in unsafe root directory');
  }
  if (!fs.existsSync(src) || !fs.existsSync(path.join(src, 'plugin.json'))) {
    throw new Error(`Invalid plugin source (missing directory or plugin.json): ${src}`);
  }
  fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
  copyTree(src, dst);
  return computeDirectoryFingerprint(dst);
}

export function restorePluginSnapshot(snapshot, pluginDir) {
  const dst = path.resolve(pluginDir);
  if (isUnsafeRoot(dst)) {
    throw new Error('Refusing to restore into unsafe root directory');
  }
  if (!snapshot || snapshot.existed === false) {
    if (fs.existsSync(dst)) {
      fs.rmSync(dst, { recursive: true, force: true });
    }
    return { restored: true, existed: false, verified: !fs.existsSync(dst) };
  }
  const backup = path.resolve(snapshot.backup_path);
  if (!fs.existsSync(backup)) {
    throw new Error(`Plugin backup missing at ${backup}; cannot restore ${dst}`);
  }
  fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
  copyTree(backup, dst);
  const restoredFp = computeDirectoryFingerprint(dst);
  if (restoredFp.sha256 !== snapshot.fingerprint.sha256) {
    throw new Error(
      `Plugin restoration verification failed (${restoredFp.sha256} !== ${snapshot.fingerprint.sha256}). ` +
      `Backup preserved at: ${backup}`
    );
  }
  return {
    restored: true,
    existed: true,
    verified: true,
    fingerprint: restoredFp
  };
}

export function installSignalHandlers(onSignal) {
  let handled = false;
  const handler = sig => {
    if (handled) return;
    handled = true;
    try {
      onSignal(sig);
    } finally {
      process.exit(sig === 'SIGINT' ? 130 : 143);
    }
  };
  process.on('SIGINT', handler);
  process.on('SIGTERM', handler);
  return () => {
    process.off('SIGINT', handler);
    process.off('SIGTERM', handler);
  };
}
