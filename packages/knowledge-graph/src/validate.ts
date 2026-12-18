import type { KnowledgeDataset } from "./schema";

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
}

export function validateKnowledgeDataset(dataset: KnowledgeDataset): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const itemIds = new Set(dataset.items.map((item) => item.id));
  const recipeIds = new Set<string>();

  if (dataset.schemaVersion !== "1.0") {
    issues.push({ code: "unsupported-schema-version", path: "schemaVersion", message: "Unsupported knowledge schema version.", severity: "error" });
  }
  if (!dataset.modpack.id || !dataset.modpack.minecraftVersion) {
    issues.push({ code: "missing-modpack-identity", path: "modpack", message: "Modpack id and Minecraft version are required.", severity: "error" });
  }

  dataset.items.forEach((item, index) => {
    if (!item.id.includes(":")) {
      issues.push({ code: "invalid-resource-id", path: `items[${index}].id`, message: "Resource identifiers must include a namespace.", severity: "error" });
    }
    item.evidence.forEach((evidence, evidenceIndex) => {
      if (evidence.confidence < 0 || evidence.confidence > 1) {
        issues.push({ code: "invalid-confidence", path: `items[${index}].evidence[${evidenceIndex}].confidence`, message: "Confidence must be between 0 and 1.", severity: "error" });
      }
    });
  });

  dataset.recipes.forEach((recipe, index) => {
    if (recipeIds.has(recipe.id)) {
      issues.push({ code: "duplicate-recipe-id", path: `recipes[${index}].id`, message: `Duplicate recipe id: ${recipe.id}`, severity: "error" });
    }
    recipeIds.add(recipe.id);
    if (!recipe.inputs.length || !recipe.outputs.length) {
      issues.push({ code: "incomplete-recipe", path: `recipes[${index}]`, message: "Recipes require at least one input and one output.", severity: "warning" });
    }
    [...recipe.inputs, ...recipe.outputs].forEach((ingredient, ingredientIndex) => {
      if (!Number.isFinite(ingredient.quantity) || ingredient.quantity <= 0) {
        issues.push({ code: "invalid-quantity", path: `recipes[${index}].ingredients[${ingredientIndex}]`, message: "Ingredient quantities must be positive finite numbers.", severity: "error" });
      }
      if (!ingredient.isTag && !itemIds.has(ingredient.id)) {
        issues.push({ code: "unresolved-item-reference", path: `recipes[${index}].ingredients[${ingredientIndex}]`, message: `No extracted item matches ${ingredient.id}.`, severity: "warning" });
      }
    });
  });

  return issues;
}
