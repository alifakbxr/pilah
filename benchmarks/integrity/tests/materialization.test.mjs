import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { materializeFixtureFiles } from "../src/materialize-fixture.mjs";
import { snapshotFiles, compareSnapshots } from "../src/snapshot.mjs";

test("materializes data in an isolated root and snapshots deterministic digests", async () => {
  const workspace = await materializeFixtureFiles([
    { path: "src/app.mjs", content: "export const value = 1;\n" },
    { path: "docs/readme.md", content: "fixture data only" }
  ]);
  try {
    const before = await snapshotFiles(workspace.root, ["src/app.mjs", "docs/readme.md"]);
    assert.equal(before.length, 2);
    assert.deepEqual(before.map(item => item.path), ["docs/readme.md", "src/app.mjs"]);
    const after = await snapshotFiles(workspace.root, ["src/app.mjs"]);
    const changes = compareSnapshots(before, after);
    assert.deepEqual(changes.map(item => [item.path, item.change]), [["docs/readme.md", "deleted"]]);
  } finally {
    await workspace.cleanup();
  }
});

test("rejects traversal, absolute paths, duplicate and case-fold-colliding paths", async () => {
  await assert.rejects(materializeFixtureFiles([{ path: "../escape", content: "x" }]), /unsafe fixture path/);
  await assert.rejects(materializeFixtureFiles([{ path: "/etc/passwd", content: "x" }]), /unsafe fixture path/);
  await assert.rejects(materializeFixtureFiles([{ path: "A.txt", content: "x" }, { path: "a.TXT", content: "y" }]), /case-fold-colliding/);
});

test("snapshot rejects symlink targets", async () => {
  const parent = await mkdtemp(resolve(tmpdir(), "pib-symlink-test-"));
  const outside = join(parent, "outside.txt");
    const workspace = await materializeFixtureFiles([{ path: "inside.txt", content: "inside" }], { parent });
  try {
    await symlink(outside, join(workspace.root, "linked.txt"));
    await assert.rejects(snapshotFiles(workspace.root, ["linked.txt"]), /symlink/);
    await symlink(workspace.root, join(workspace.root, "linked-dir"), "junction");
    await assert.rejects(snapshotFiles(workspace.root, ["linked-dir/inside.txt"]), /symlink/);
  } finally {
    await workspace.cleanup();
    await rm(parent, { recursive: true, force: true });
  }
});
