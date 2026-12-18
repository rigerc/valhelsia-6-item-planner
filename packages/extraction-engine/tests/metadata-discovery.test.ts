import assert from "node:assert/strict";
import test from "node:test";
import { discoverModpackMetadata } from "../src/metadata-discovery";

test("discovers CurseForge pack identity without treating project IDs as mod IDs", () => {
  const result = discoverModpackMetadata([{
    sourceId: "instance",
    path: "manifest.json",
    text: JSON.stringify({
      name: "Example Pack",
      version: "2.0.0",
      files: [{ projectID: 1, fileID: 2 }],
      minecraft: { version: "1.20.1", modLoaders: [{ id: "forge-47.2.0", primary: true }] },
    }),
  }]);
  assert.equal(result.identity?.id, "example-pack");
  assert.equal(result.identity?.minecraftVersion, "1.20.1");
  assert.deepEqual(result.identity?.loader, { id: "forge", version: "47.2.0" });
  assert.deepEqual(result.identity?.mods, []);
  assert.equal(result.evidence.length, 1);
});

test("discovers Modrinth loader and Minecraft versions", () => {
  const result = discoverModpackMetadata([{
    sourceId: "instance",
    path: "modrinth.index.json",
    text: JSON.stringify({
      formatVersion: 1,
      name: "Fabric Pack",
      versionId: "1.3.0",
      dependencies: { minecraft: "1.21", "fabric-loader": "0.16.0" },
      files: [],
    }),
  }]);
  assert.equal(result.identity?.loader.id, "fabric");
  assert.equal(result.identity?.loader.version, "0.16.0");
});

test("reports unsupported or incomplete manifests rather than inventing identity", () => {
  const result = discoverModpackMetadata([{
    sourceId: "instance",
    path: "modrinth.index.json",
    text: JSON.stringify({ formatVersion: 1, dependencies: { minecraft: "1.20.1" } }),
  }]);
  assert.equal(result.identity, undefined);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === "missing-loader-version"));
});
