import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import * as yazl from "yazl";
import test from "node:test";
import { discoverModpackInstance } from "../../node-host/src/modpack-instance";

async function writeJar(filePath: string, entries: Record<string, string>): Promise<void> {
  const zip = new yazl.ZipFile();
  const output = pipeline(zip.outputStream, createWriteStream(filePath));
  for (const [entryPath, content] of Object.entries(entries)) {
    zip.addBuffer(Buffer.from(content), entryPath);
  }
  zip.end();
  await output;
}

test("discovers instance manifest and installed Fabric JAR metadata from disk", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "quest-intelligence-"));
  try {
    await mkdir(path.join(root, "mods", "nested"), { recursive: true });
    await writeFile(path.join(root, "modrinth.index.json"), JSON.stringify({
      formatVersion: 1,
      name: "Test Instance",
      versionId: "1.0",
      dependencies: { minecraft: "1.21", "fabric-loader": "0.16.0" },
      files: [],
    }));
    await writeJar(path.join(root, "mods", "nested", "sample.jar"), {
      "fabric.mod.json": JSON.stringify({
        schemaVersion: 1, id: "sample_mod", version: "2.1.0", name: "Sample Mod",
        depends: { fabricloader: ">=0.15" },
      }),
    });

    const result = await discoverModpackInstance(root);
    assert.equal(result.identity?.id, "test-instance");
    assert.equal(result.identity?.minecraftVersion, "1.21");
    assert.deepEqual(result.identity?.mods, [{ id: "sample_mod", version: "2.1.0" }]);
    assert.equal(result.modDiscovery.metadata[0].name, "Sample Mod");
    assert.equal(result.modDiscovery.metadata[0].archivePath, "mods/nested/sample.jar");
    assert.ok(!result.diagnostics.some((entry) => entry.code === "mod-archive-read-failed"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reports missing mods directory without inventing a mod inventory", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "quest-intelligence-empty-"));
  try {
    const result = await discoverModpackInstance(root);
    assert.equal(result.identity, undefined);
    assert.deepEqual(result.modDiscovery.mods, []);
    assert.ok(result.diagnostics.some((entry) => entry.code === "no-mod-jars-found"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
