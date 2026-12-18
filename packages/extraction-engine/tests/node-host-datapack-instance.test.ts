import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import * as yazl from "yazl";
import test from "node:test";
import { discoverDatapacksInInstance } from "../../node-host/src/datapack-instance";

async function writeZip(filePath: string, entries: Record<string, string>): Promise<void> {
  const zip = new yazl.ZipFile();
  const output = pipeline(zip.outputStream, createWriteStream(filePath));
  for (const [entryPath, content] of Object.entries(entries)) zip.addBuffer(Buffer.from(content), entryPath);
  zip.end();
  await output;
}

test("discovers directory and ZIP datapacks in instance and world datapack roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "datapack-discovery-"));
  try {
    const directoryPack = path.join(root, "datapacks", "base-pack");
    const worldPack = path.join(root, "saves", "World One", "datapacks", "world-pack");
    await mkdir(path.join(directoryPack, "data", "example", "recipes"), { recursive: true });
    await mkdir(path.join(worldPack, "data", "example", "loot_tables"), { recursive: true });
    await mkdir(path.join(root, "datapacks"), { recursive: true });
    await writeFile(path.join(directoryPack, "data", "example", "recipes", "plank.json"), JSON.stringify({
      type: "minecraft:crafting_shapeless",
      ingredients: [{ item: "minecraft:oak_log" }],
      result: { id: "example:plank", count: 4 },
    }));
    await writeFile(path.join(worldPack, "data", "example", "loot_tables", "test.json"), JSON.stringify({ pools: [] }));
    await writeZip(path.join(root, "datapacks", "zip-pack.zip"), {
      "data/example/tags/items/woods.json": JSON.stringify({ values: ["minecraft:oak_log"] }),
      "pack.mcmeta": JSON.stringify({ pack: { pack_format: 48, description: "Test" } }),
    });

    const result = await discoverDatapacksInInstance(root);
    assert.equal(result.datapackPacks.length, 3);
    assert.ok(result.recipes.some((recipe) => recipe.id === "example:plank"));
    assert.ok(result.tags.some((tag) => tag.id === "#example:woods"));
    assert.ok(result.lootTables.some((table) => table.id === "example:test"));
    assert.equal(result.diagnostics.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("enforces JSON file size limits and reports missing datapack roots", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "datapack-limits-"));
  try {
    const pack = path.join(root, "datapacks", "large");
    await mkdir(path.join(pack, "data", "example", "recipes"), { recursive: true });
    await writeFile(path.join(pack, "data", "example", "recipes", "big.json"), JSON.stringify({ type: "x", result: "minecraft:stone", payload: "large" }));
    const result = await discoverDatapacksInInstance(root, { maxJsonBytes: 16 });
    assert.ok(result.diagnostics.some((entry) => entry.code === "datapack-read-failed"));
    assert.equal(result.recipes.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  const empty = await mkdtemp(path.join(os.tmpdir(), "datapack-empty-"));
  try {
    const result = await discoverDatapacksInInstance(empty);
    assert.ok(result.diagnostics.some((entry) => entry.code === "no-datapacks-found"));
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
});
