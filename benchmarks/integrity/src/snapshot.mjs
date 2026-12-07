import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { validateRelativePath } from "./validate.mjs";

function contained(root, target) {
  const rel = relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`));
}

export async function snapshotFiles(root, paths) {
  const realRoot = await realpath(root);
  const unique = new Set();
  const entries = [];
  for (const value of paths) {
    if (!validateRelativePath(value)) throw new Error(`unsafe snapshot path: ${String(value)}`);
    const path = value.replaceAll("\\", "/");
    if (unique.has(path)) throw new Error(`duplicate snapshot path: ${path}`);
    unique.add(path);
    let target = realRoot;
    const parts = path.split("/");
    for (let index = 0; index < parts.length; index++) {
      target = resolve(target, parts[index]);
      const partStat = await lstat(target);
      if (partStat.isSymbolicLink()) throw new Error("snapshot path contains a symlink");
      if (index < parts.length - 1 && !partStat.isDirectory()) throw new Error("snapshot path parent is not a directory");
    }
    if (!contained(realRoot, target)) throw new Error("snapshot path escapes root");
    const stat = await lstat(target);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`snapshot target is not a regular file: ${path}`);
    const actual = await realpath(target);
    if (!contained(realRoot, actual)) throw new Error("snapshot target resolves outside root");
    const bytes = await readFile(actual);
    entries.push({ path, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length });
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

export function compareSnapshots(before, after) {
  const left = new Map(before.map(entry => [entry.path, entry]));
  const right = new Map(after.map(entry => [entry.path, entry]));
  const paths = [...new Set([...left.keys(), ...right.keys()])].sort();
  return paths.flatMap(path => {
    const a = left.get(path), b = right.get(path);
    if (!a) return [{ path, change: "added", before: null, after: b.sha256 }];
    if (!b) return [{ path, change: "deleted", before: a.sha256, after: null }];
    if (a.sha256 !== b.sha256) return [{ path, change: "modified", before: a.sha256, after: b.sha256 }];
    return [];
  });
}
