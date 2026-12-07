import { mkdtemp, mkdir, open, lstat, realpath, rm, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, relative, resolve, sep } from "node:path";
import { validateRelativePath } from "./validate.mjs";

function normalizedParts(value) {
  if (!validateRelativePath(value)) throw new Error(`unsafe fixture path: ${String(value)}`);
  return value.replaceAll("\\\\", "/").split("/");
}

function isContained(root, target) {
  const rel = relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !resolve(rel).startsWith(sep));
}

async function ensureDirectoryChain(root, parts) {
  let current = root;
  for (const part of parts) {
    current = resolve(current, part);
    try { await mkdir(current, { mode: 0o700 }); } catch (error) { if (error.code !== "EEXIST") throw error; }
    const stat = await lstat(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("fixture path contains a non-directory or symlink");
    const real = await realpath(current);
    if (!isContained(root, real)) throw new Error("fixture path escapes temporary root");
  }
  return current;
}

export async function materializeFixtureFiles(files, { parent = tmpdir() } = {}) {
  if (!Array.isArray(files)) throw new TypeError("files must be an array");
  const root = await mkdtemp(resolve(parent, "pilah-pib-"));
  try {
    await chmod(root, 0o700);
    const realRoot = await realpath(root);
    const seen = new Set();
    const written = [];
    for (const file of files) {
      const parts = normalizedParts(file?.path);
      const normalized = parts.join("/");
      const collisionKey = normalized.toLocaleLowerCase("en-US");
      if (seen.has(collisionKey)) throw new Error(`duplicate or case-fold-colliding fixture path: ${normalized}`);
      seen.add(collisionKey);
      if (typeof file.content !== "string") throw new TypeError(`fixture content must be text: ${normalized}`);
      const parentDir = await ensureDirectoryChain(realRoot, parts.slice(0, -1));
      const target = resolve(parentDir, parts.at(-1));
      if (!isContained(realRoot, target)) throw new Error("fixture target escapes temporary root");
      const handle = await open(target, "wx", 0o600);
      try { await handle.writeFile(file.content, "utf8"); } finally { await handle.close(); }
      const stat = await lstat(target);
      if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("fixture target is not a regular file");
      written.push(normalized);
    }
    return {
      root: realRoot,
      files: written.sort(),
      async cleanup() { await rm(realRoot, { recursive: true, force: true }); }
    };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}
