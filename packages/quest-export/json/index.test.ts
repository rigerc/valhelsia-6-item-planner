import test from "node:test";
import assert from "node:assert/strict";
import { exportQuestJson, importQuestJson } from "./index";
import type { CanonicalQuestDocument } from "../../quest-engine/src/schema";

const document: CanonicalQuestDocument = {
  schemaVersion: "1.0",
  quests: [{
    id: "opportunity.minecraft%3Airon_ingot",
    title: "Craft Iron Ingot",
    description: "Produce iron.",
    category: "minecraft",
    progressionStage: "stage_1",
    difficulty: "easy",
    objectives: [{ id: "craft_iron", type: "item_craft", target: "minecraft:iron_ingot", quantity: 1 }],
    prerequisites: [],
    alternativeCompletion: [[{ id: "smelt_iron", type: "recipe_craft", target: "minecraft:iron_smelting" }]],
    rewards: [],
    compatibility: { modpackId: "test-pack", minecraftVersion: "1.20.1" },
    metadata: { generation: "derived", confidence: 0.9, reviewStatus: "suggested", evidence: ["recipe"] },
  }],
};

test("exports and imports a canonical quest document without changing its data", () => {
  const json = exportQuestJson(document);
  assert.deepEqual(importQuestJson(json), document);
  assert.equal(json, exportQuestJson(document));
});

test("supports compact JSON output", () => {
  const json = exportQuestJson(document, { indent: 0 });
  assert.equal(json.includes("\n"), false);
  assert.deepEqual(importQuestJson(json), document);
});

test("rejects unsupported schema versions and malformed quest documents", () => {
  assert.throws(() => exportQuestJson({ schemaVersion: "9.0", quests: [] } as never), /Unsupported quest schema version/);
  assert.throws(() => importQuestJson("{"), /Invalid quest JSON/);
  assert.throws(() => importQuestJson(JSON.stringify({ schemaVersion: "1.0", quests: [{ id: "bad" }] })), /canonical quest shape/);
  assert.throws(() => exportQuestJson(document, { indent: -1 }), /indentation/);
});
