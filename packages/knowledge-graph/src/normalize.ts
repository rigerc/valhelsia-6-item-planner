import type { IngredientReference, KnowledgeItem, KnowledgeRecipe, SourceEvidence } from "./schema";

/** Structural input contract matching the legacy planner's extracted item shape. */
export interface LegacyItemInput {
  id: string;
  name: string;
  mod: string;
  tags?: string[];
}

/** Structural input contract matching the legacy planner's extracted recipe shape. */
export interface LegacyRecipeIngredientInput {
  item: string;
  count: number;
  alternatives?: string[];
}

export interface LegacyRecipeInput {
  id: string;
  type: string;
  machine?: string;
  inputs: LegacyRecipeIngredientInput[];
  outputs: LegacyRecipeIngredientInput[];
  canonicalId?: string;
}

const derivedEvidence: SourceEvidence = {
  source: "existing-planner-dataset",
  confidence: 0.9,
};

export function normalizeItem(item: LegacyItemInput, evidence: SourceEvidence = derivedEvidence): KnowledgeItem {
  const namespace = item.id.replace(/^#/, "").split(":")[0] || "minecraft";
  const isTag = item.id.startsWith("#");
  return {
    id: item.id,
    kind: isTag ? "tag" : "item",
    displayName: item.name,
    namespace,
    modId: isTag ? namespace : item.mod,
    tags: item.tags ?? [],
    evidence: [{ ...evidence }],
  };
}

function normalizeIngredient(value: LegacyRecipeIngredientInput): IngredientReference {
  return {
    id: value.item,
    quantity: value.count,
    ...(value.alternatives?.length ? { alternatives: [...value.alternatives] } : {}),
    ...(value.item.startsWith("#") ? { isTag: true } : {}),
  };
}

export function normalizeRecipe(recipe: LegacyRecipeInput, evidence: SourceEvidence = derivedEvidence): KnowledgeRecipe {
  return {
    id: recipe.canonicalId ?? recipe.id,
    type: recipe.type,
    ...(recipe.machine ? { machineId: recipe.machine } : {}),
    inputs: recipe.inputs.map(normalizeIngredient),
    outputs: recipe.outputs.map(normalizeIngredient),
    primaryOutputId: recipe.id,
    evidence: [{ ...evidence, locator: evidence.locator ?? recipe.id }],
  };
}
