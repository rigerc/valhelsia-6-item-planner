import type { Item } from "../../../src/types/item";
import type { Recipe } from "../../../src/types/recipe";
import type { IngredientReference, KnowledgeItem, KnowledgeRecipe, SourceEvidence } from "./schema";

const derivedEvidence: SourceEvidence = {
  source: "existing-planner-dataset",
  confidence: 0.9,
};

export function normalizeItem(item: Item): KnowledgeItem {
  const [namespace = "minecraft", ...path] = item.id.split(":");
  const isTag = item.id.startsWith("#");
  return {
    id: item.id,
    kind: isTag ? "tag" : "item",
    displayName: item.name,
    namespace: isTag ? (item.id.slice(1).split(":")[0] ?? namespace) : namespace,
    modId: item.mod,
    tags: item.tags ?? [],
    evidence: [{ ...derivedEvidence }],
  };
}

function normalizeIngredient(value: { item: string; count: number; alternatives?: string[] }): IngredientReference {
  return {
    id: value.item,
    quantity: value.count,
    ...(value.alternatives?.length ? { alternatives: [...value.alternatives] } : {}),
    ...(value.item.startsWith("#") ? { isTag: true } : {}),
  };
}

export function normalizeRecipe(recipe: Recipe): KnowledgeRecipe {
  return {
    id: recipe.id,
    type: recipe.type,
    machineId: recipe.machine,
    inputs: recipe.inputs.map(normalizeIngredient),
    outputs: recipe.outputs.map(normalizeIngredient),
    evidence: [{ ...derivedEvidence, locator: recipe.id }],
  };
}
