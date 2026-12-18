import assert from "node:assert/strict";
import test from "node:test";
import { extractDatapackFiles } from "../src/datapack-json-adapter";

test("extracts recipes, item and block tags, loot tables, and advancements", () => {
  const result = extractDatapackFiles([{
    sourceId: "test-pack",
    packPath: "datapacks/example",
    files: {
      "data/example/recipes/iron_plate.json": JSON.stringify({
        type: "minecraft:crafting_shaped",
        pattern: ["II", " I"],
        key: { I: { items: ["minecraft:iron_ingot", "example:steel_ingot"] } },
        result: { id: "example:iron_plate", count: 2 },
      }),
      "data/example/tags/items/ingots.json": JSON.stringify({
        replace: false,
        values: ["minecraft:iron_ingot", { id: "example:steel_ingot", required: false }],
      }),
      "data/example/tags/blocks/mineable/pickaxe.json": JSON.stringify({
        values: ["minecraft:stone", "#minecraft:needs_stone_tool"],
      }),
      "data/example/loot_tables/chests/test.json": JSON.stringify({
        type: "minecraft:chest",
        pools: [{ rolls: 1, entries: [{ type: "minecraft:item", name: "minecraft:diamond" }] }],
      }),
      "data/example/advancements/root.json": JSON.stringify({
        criteria: { tick: { trigger: "minecraft:tick" } },
        requirements: [["tick"]],
      }),
    },
  }]);

  const recipe = result.recipes.find((entry) => entry.id === "example:iron_plate");
  assert.ok(recipe);
  assert.equal(recipe.type, "minecraft:crafting_shaped");
  assert.deepEqual(recipe.inputs, [{
    id: "minecraft:iron_ingot",
    quantity: 3,
    alternatives: ["example:steel_ingot"],
  }]);
  assert.deepEqual(recipe.outputs, [{ id: "example:iron_plate", quantity: 2 }]);
  assert.ok(result.items.some((item) => item.id === "minecraft:iron_ingot" && item.tags.includes("#example:ingots")));
  assert.ok(result.items.some((item) => item.id === "#example:mineable/pickaxe" && item.kind === "tag"));
  assert.equal(result.tags.find((tag) => tag.id === "#example:mineable/pickaxe")?.target, "block");
  assert.equal(result.lootTables[0].id, "example:chests/test");
  assert.equal(result.advancements[0].id, "example:root");
  assert.ok(result.evidence.length >= 5);
});

test("supports singular recipe and item-tag directories and replacement tags", () => {
  const result = extractDatapackFiles([
    {
      sourceId: "base",
      packPath: "datapacks/base",
      files: {
        "data/example/tags/item/gems.json": JSON.stringify({ values: ["minecraft:emerald", "minecraft:diamond"] }),
        "data/example/recipe/gem_block.json": JSON.stringify({
          type: "minecraft:crafting_shapeless",
          ingredients: [{ item: "minecraft:emerald" }, { tag: "example:gems" }],
          result: "example:gem_block",
        }),
      },
    },
    {
      sourceId: "override",
      packPath: "datapacks/override",
      files: {
        "data/example/tags/items/gems.json": JSON.stringify({ replace: true, values: ["minecraft:diamond"] }),
      },
    },
  ]);
  assert.deepEqual(result.tags.find((tag) => tag.id === "#example:gems")?.values, [
    { id: "minecraft:diamond", tag: false, required: true },
  ]);
  assert.deepEqual(result.recipes[0].inputs, [
    { id: "minecraft:emerald", quantity: 1 },
    { id: "#example:gems", quantity: 1, isTag: true },
  ]);
});

test("reports invalid resources and skips recipes without static outputs", () => {
  const result = extractDatapackFiles([{
    sourceId: "broken",
    packPath: "datapacks/broken",
    files: {
      "data/example/recipes/bad.json": "{",
      "data/example/recipes/dynamic.json": JSON.stringify({ type: "example:dynamic", ingredients: [] }),
      "data/example/tags/items/bad.json": JSON.stringify({ values: [null] }),
    },
  }]);
  assert.equal(result.recipes.length, 0);
  assert.ok(result.diagnostics.some((entry) => entry.code === "invalid-datapack-json"));
  assert.ok(result.diagnostics.some((entry) => entry.code === "recipe-output-missing"));
  assert.ok(result.diagnostics.some((entry) => entry.code === "invalid-tag-entry"));
});
