import * as assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ExtractionAdapterRegistry } from "../src/registry";
import { PlannerJsonAdapter } from "../src/planner-json-adapter";
import { runExtraction } from "../src/pipeline";
import type { ExtractionContext, ExtractionSource } from "../src/schema";

const source: ExtractionSource = {
  id: "fixture",
  kind: "directory",
  location: "/fixture",
  format: "planner-json-v1",
};

const context = (overrides: Partial<ExtractionContext> = {}): ExtractionContext => ({
  sources: [source],
  options: {},
  modpackIdentity: {
    id: "fixture-pack",
    name: "Fixture Pack",
    minecraftVersion: "1.20.1",
    loader: { id: "forge", version: "47.2.0" },
    mods: [{ id: "minecraft", version: "1.20.1" }],
  },
  readText: async (_source, path) => {
    const files: Record<string, string> = {
      "items.json": JSON.stringify([
        { id: "minecraft:stick", name: "Stick", mod: "minecraft" },
        { id: "#forge:rods/wooden", name: "#Forge:Wooden Rods", mod: "tag" },
      ]),
      "recipes.json": JSON.stringify([
        {
          id: "minecraft:widget",
          type: "test:crafting",
          machine: "minecraft:crafting_table",
          inputs: [{ item: "minecraft:stick", count: 2 }],
          outputs: [{ item: "minecraft:widget", count: 1 }],
        },
        {
          id: "minecraft:widget",
          type: "test:crafting",
          machine: "minecraft:crafting_table",
          inputs: [{ item: "#forge:rods/wooden", count: 1 }],
          outputs: [{ item: "minecraft:widget", count: 1 }],
        },
      ]),
      "tags.json": JSON.stringify({
        "#forge:rods/wooden": ["minecraft:stick", "example:missing_item"],
      }),
    };
    const value = files[path];
    if (value === undefined) throw new Error(`Unexpected fixture path: ${path}`);
    return value;
  },
  ...overrides,
});

test("planner adapter preserves duplicate-output recipes and source identity", async () => {
  const result = await new PlannerJsonAdapter().extract(source, context());

  assert.equal(result.recipes.length, 2);
  assert.notEqual(result.recipes[0]?.id, result.recipes[1]?.id);
  assert.equal(result.recipes[0]?.primaryOutputId, "minecraft:widget");
  assert.equal(result.recipes[1]?.primaryOutputId, "minecraft:widget");
  assert.ok(result.items.some((item) => item.id === "example:missing_item" && item.kind === "unknown"));
  assert.ok(result.items.find((item) => item.id === "minecraft:stick")?.tags.includes("#forge:rods/wooden"));
  assert.ok(result.diagnostics.some((issue) => issue.code === "tag-members-added-as-placeholders"));
});

test("extraction pipeline registers adapter and preserves normalized dataset", async () => {
  const registry = new ExtractionAdapterRegistry();
  registry.register(new PlannerJsonAdapter());
  const run = await runExtraction(registry, context(), () => new Date("2026-01-01T00:00:00.000Z"));

  assert.equal(run.engineVersion, "1.0");
  assert.equal(run.result.modpack.id, "fixture-pack");
  assert.equal(run.result.items.length, 3);
  assert.equal(run.result.recipes.length, 2);
  assert.equal(run.result.evidence.length, 3);
});

test("planner adapter rejects missing explicit modpack identity", async () => {
  await assert.rejects(
    () => new PlannerJsonAdapter().extract(source, context({ modpackIdentity: undefined })),
    /explicit modpackIdentity/,
  );
});

test("checked-in modpack exports are extracted without dropping recipes or tag references", async () => {
  const realContext = context({
    readText: async (_source, path) => readFile(new URL(`../../../${path}`, import.meta.url), "utf8"),
  });
  const result = await new PlannerJsonAdapter().extract(source, realContext);
  const recipeIds = new Set(result.recipes.map((recipe) => recipe.id));

  assert.equal(result.items.length, 17_398);
  assert.equal(result.recipes.length, 20_187);
  assert.equal(recipeIds.size, 20_187);
  assert.ok(result.items.some((item) => item.kind === "unknown"));
  assert.ok(result.diagnostics.some((issue) => issue.code === "tag-members-added-as-placeholders"));
  assert.equal(result.diagnostics.some((issue) => issue.code === "invalid-item-record" || issue.code === "invalid-recipe-record"), false);
});
