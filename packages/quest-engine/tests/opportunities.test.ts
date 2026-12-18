import test from "node:test";
import assert from "node:assert/strict";
import { discoverQuestOpportunities } from "../src/opportunities";
import { validateCanonicalQuests } from "../src/validation";
import type { KnowledgeDataset } from "../../knowledge-graph/src/schema";

function fixture(): KnowledgeDataset {
  const evidence = [{ source: "fixture", confidence: 0.9 }];
  return {
    schemaVersion: "1.0",
    modpack: { id: "fixture-pack", name: "Fixture Pack", minecraftVersion: "1.20.1", loader: { id: "fabric" }, mods: [] },
    generatedAt: "2026-01-01T00:00:00.000Z",
    items: ["minecraft:log", "minecraft:plank", "example:alloy", "example:unknown"].map((id) => ({
      id, kind: id === "example:unknown" ? "unknown" : "item",
      namespace: id.split(":")[0], modId: id.split(":")[0], tags: [], evidence,
    })),
    recipes: [
      { id: "planks", type: "crafting", inputs: [{ id: "minecraft:log", quantity: 1 }], outputs: [{ id: "minecraft:plank", quantity: 4 }], evidence },
      { id: "alloy-a", type: "smelting", inputs: [{ id: "minecraft:plank", quantity: 2 }], outputs: [{ id: "example:alloy", quantity: 1 }], evidence },
      { id: "alloy-b", type: "machine", inputs: [{ id: "minecraft:log", quantity: 1 }], outputs: [{ id: "example:alloy", quantity: 1 }], evidence },
      { id: "unknown-output", type: "crafting", inputs: [{ id: "minecraft:log", quantity: 1 }], outputs: [{ id: "example:unknown", quantity: 1 }], evidence },
    ],
  };
}

test("discovers portable quest opportunities and preserves alternative recipe paths", () => {
  const result = discoverQuestOpportunities(fixture());
  const alloy = result.quests.find((quest) => quest.id === "opportunity.example%3Aalloy");
  assert.ok(alloy);
  assert.equal(alloy.compatibility.modpackId, "fixture-pack");
  assert.equal(alloy.metadata.generation, "derived");
  assert.equal(alloy.metadata.reviewStatus, "suggested");
  assert.equal(alloy.objectives[0]?.type, "item_craft");
  assert.equal(alloy.alternativeCompletion?.length, 1);
  assert.equal(result.quests.some((quest) => quest.id === "opportunity.minecraft%3Aplank"), true);
  assert.ok(result.diagnostics.some((entry) => entry.code === "missing-item" && entry.target === "example:unknown"));
});

test("validates generated candidates against the source item and recipe catalogues", () => {
  const dataset = fixture();
  const discovered = discoverQuestOpportunities(dataset);
  const issues = validateCanonicalQuests({ schemaVersion: "1.0", quests: discovered.quests }, dataset);
  assert.deepEqual(issues, []);
});

test("rejects candidates with unknown item targets, missing prerequisites and incompatible versions", () => {
  const dataset = fixture();
  const discovered = discoverQuestOpportunities(dataset);
  const quest = discovered.quests[0]!;
  quest.compatibility.minecraftVersion = "1.21";
  quest.objectives[0]!.target = "missing:item";
  quest.prerequisites = [{ questId: "missing.quest" }];
  const issues = validateCanonicalQuests({ schemaVersion: "1.0", quests: [quest] }, dataset);
  assert.ok(issues.some((issue) => issue.code === "incompatible-modpack"));
  assert.ok(issues.some((issue) => issue.code === "unsupported-item-target"));
  assert.ok(issues.some((issue) => issue.code === "missing-prerequisite"));
});

test("rejects a progression graph from another modpack", () => {
  const dataset = fixture();
  const graph = { ...discoverQuestOpportunities(dataset), modpackId: "other-pack" };
  assert.throws(() => discoverQuestOpportunities(dataset, graph as never), /same modpack/);
});
