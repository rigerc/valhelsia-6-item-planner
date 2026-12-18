import assert from "node:assert/strict";
import test from "node:test";
import { discoverInstalledMods } from "../src/mod-jar-metadata";

test("extracts Forge and NeoForge mod IDs, versions, names, and dependencies", () => {
  const result = discoverInstalledMods([
    { sourceId: "instance", archivePath: "mods/example-forge.jar", entries: {
      "META-INF/mods.toml": `
[[mods]]
modId="example"
version="1.2.3"
displayName="Example Mod"

[[dependencies.example]]
modId="forge"
mandatory=true
versionRange="[47,)"
`,
    } },
    { sourceId: "instance", archivePath: "mods/example-neoforge.jar", entries: {
      "META-INF/neoforge.mods.toml": `
[[mods]]
modId="neo_example"
version="2.0"
displayName="Neo Example"
`,
    } },
  ]);
  assert.deepEqual(result.mods, [{ id: "example", version: "1.2.3" }, { id: "neo_example", version: "2.0" }]);
  assert.equal(result.metadata[0].name, "Example Mod");
  assert.deepEqual(result.metadata[0].dependencies, [{ modId: "forge", versionRange: "[47,)", mandatory: true }]);
});

test("extracts Fabric metadata and dependency constraints", () => {
  const result = discoverInstalledMods([{ sourceId: "instance", archivePath: "mods/fabric.jar", entries: {
    "fabric.mod.json": JSON.stringify({
      schemaVersion: 1, id: "fabric_example", version: "3.4.0", name: "Fabric Example",
      depends: { minecraft: ">=1.20", fabricloader: ">=0.15" }, recommends: { modmenu: "*" },
    }),
  } }]);
  assert.deepEqual(result.mods, [{ id: "fabric_example", version: "3.4.0" }]);
  assert.deepEqual(result.metadata[0].dependencies, [
    { modId: "minecraft", versionRange: ">=1.20", mandatory: true },
    { modId: "fabricloader", versionRange: ">=0.15", mandatory: true },
    { modId: "modmenu", versionRange: "*", mandatory: false },
  ]);
});

test("extracts Quilt loader metadata", () => {
  const result = discoverInstalledMods([{ sourceId: "instance", archivePath: "mods/quilt.jar", entries: {
    "quilt.mod.json": JSON.stringify({ quilt_loader: {
      group: "org.example", id: "quilt_example", version: "1.0.0",
      metadata: { name: "Quilt Example" },
      depends: [{ id: "quilt_loader", versions: ">=0.26" }, { id: "optional_lib", optional: true }],
    } }),
  } }]);
  assert.equal(result.mods[0].id, "quilt_example");
  assert.equal(result.metadata[0].name, "Quilt Example");
  assert.deepEqual(result.metadata[0].dependencies, [
    { modId: "quilt_loader", versionRange: ">=0.26", mandatory: true },
    { modId: "optional_lib", mandatory: false },
  ]);
});

test("reports missing, invalid, and duplicate metadata without dropping diagnostics", () => {
  const result = discoverInstalledMods([
    { sourceId: "instance", archivePath: "mods/no-metadata.jar", entries: {} },
    { sourceId: "instance", archivePath: "mods/bad.jar", entries: { "fabric.mod.json": "{" } },
    { sourceId: "instance", archivePath: "mods/one.jar", entries: { "fabric.mod.json": JSON.stringify({ id: "same", version: "1" }) } },
    { sourceId: "instance", archivePath: "mods/two.jar", entries: { "fabric.mod.json": JSON.stringify({ id: "same", version: "2" }) } },
  ]);
  assert.deepEqual(result.mods, [{ id: "same", version: "1" }]);
  assert.ok(result.diagnostics.some((entry) => entry.code === "missing-mod-metadata"));
  assert.ok(result.diagnostics.some((entry) => entry.code === "invalid-mod-metadata"));
  assert.ok(result.diagnostics.some((entry) => entry.code === "conflicting-mod-id"));
});
