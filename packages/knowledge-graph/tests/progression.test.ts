import test from "node:test";
import assert from "node:assert/strict";
import { inferProgression } from "../src/progression";
import type { KnowledgeDataset } from "../src/schema";

function dataset(): KnowledgeDataset {
  const evidence = [{ source: "fixture", confidence: 0.95 }];
  return {
    schemaVersion: "1.0",
    modpack: { id: "fixture", name: "Fixture", minecraftVersion: "1.20.1", loader: { id: "fabric" }, mods: [] },
    generatedAt: "2025-01-01T00:00:00.000Z",
    items: ["minecraft:log", "minecraft:plank", "minecraft:stick", "example:tool", "example:cycle_a", "example:cycle_b"].map((id) => ({
      id, kind: "item", namespace: id.split(":")[0], modId: id.split(":")[0], tags: [], evidence,
    })),
    recipes: [
      { id: "planks", type: "crafting", inputs: [{ id: "minecraft:log", quantity: 1 }], outputs: [{ id: "minecraft:plank", quantity: 4 }], evidence },
      { id: "sticks", type: "crafting", inputs: [{ id: "minecraft:plank", quantity: 2 }], outputs: [{ id: "minecraft:stick", quantity: 4 }], evidence },
      { id: "tool", type: "crafting", inputs: [{ id: "minecraft:stick", quantity: 2 }, { id: "minecraft:plank", quantity: 3, alternatives: ["minecraft:log"] }], outputs: [{ id: "example:tool", quantity: 1 }], evidence },
      { id: "alternative-path", type: "crafting", inputs: [{ id: "minecraft:stick", quantity: 1, alternatives: ["minecraft:log"] }], outputs: [{ id: "example:alt_result", quantity: 1 }], evidence },
      { id: "cycle-a", type: "crafting", inputs: [{ id: "example:cycle_b", quantity: 1 }], outputs: [{ id: "example:cycle_a", quantity: 1 }], evidence },
      { id: "cycle-b", type: "crafting", inputs: [{ id: "example:cycle_a", quantity: 1 }], outputs: [{ id: "example:cycle_b", quantity: 1 }], evidence },
    ],
  };
}

test("infers increasing stages and preserves conjunctive inputs and alternatives", () => {
  const result = inferProgression(dataset());
  const stages = new Map(result.nodes.map((node) => [node.itemId, node.stage]));
  assert.equal(stages.get("minecraft:log"), 0);
  assert.equal(stages.get("minecraft:plank"), 1);
  assert.equal(stages.get("minecraft:stick"), 2);
  assert.equal(stages.get("example:tool"), 3);
  assert.equal(stages.get("example:alt_result"), 1, "an alternative input uses the earliest viable source stage");
  const tool = result.transitions.find((entry) => entry.recipeId === "tool")!;
  assert.equal(tool.dependencies.filter((entry) => entry.role === "required").length, 2);
  assert.equal(tool.dependencies.filter((entry) => entry.role === "alternative").length, 1);
  assert.equal(tool.confidence, 0.95);
});

test("marks dependency cycles as unknown rather than inventing stages", () => {
  const result = inferProgression(dataset());
  const stages = new Map(result.nodes.map((node) => [node.itemId, node.stage]));
  assert.equal(stages.get("example:cycle_a"), null);
  assert.equal(stages.get("example:cycle_b"), null);
  assert.equal(result.diagnostics.filter((entry) => entry.code === "dependency-cycle").length, 2);
});

test("uses a stable, serializable graph contract", () => {
  const result = inferProgression(dataset());
  assert.equal(result.schemaVersion, "1.0");
  assert.equal(result.modpackId, "fixture");
  assert.doesNotThrow(() => JSON.stringify(result));
});
