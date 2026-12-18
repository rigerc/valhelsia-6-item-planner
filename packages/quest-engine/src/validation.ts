import type { KnowledgeDataset } from "../../knowledge-graph/src/schema";
import type { CanonicalQuestDocument } from "./schema";

export interface QuestValidationIssue {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
}

/** Validate canonical quest candidates against the exact extracted modpack dataset. */
export function validateCanonicalQuests(
  document: CanonicalQuestDocument,
  dataset: KnowledgeDataset,
): QuestValidationIssue[] {
  const issues: QuestValidationIssue[] = [];
  const itemIds = new Set(dataset.items.filter((item) => item.kind !== "unknown" && item.kind !== "tag").map((item) => item.id));
  const recipeIds = new Set(dataset.recipes.map((recipe) => recipe.id));
  const questIds = new Set(document.quests.map((quest) => quest.id));

  if (document.schemaVersion !== "1.0") {
    issues.push({ code: "unsupported-schema-version", path: "schemaVersion", message: "Unsupported canonical quest schema version.", severity: "error" });
  }

  const seen = new Set<string>();
  document.quests.forEach((quest, index) => {
    const path = `quests[${index}]`;
    if (seen.has(quest.id)) {
      issues.push({ code: "duplicate-quest-id", path: `${path}.id`, message: `Duplicate quest id: ${quest.id}`, severity: "error" });
    }
    seen.add(quest.id);

    if (quest.compatibility.modpackId !== dataset.modpack.id
      || quest.compatibility.minecraftVersion !== dataset.modpack.minecraftVersion) {
      issues.push({ code: "incompatible-modpack", path: `${path}.compatibility`, message: "Quest compatibility does not match the validated modpack and Minecraft version.", severity: "error" });
    }
    if (!Number.isFinite(quest.metadata.confidence) || quest.metadata.confidence < 0 || quest.metadata.confidence > 1) {
      issues.push({ code: "invalid-confidence", path: `${path}.metadata.confidence`, message: "Confidence must be a finite number between 0 and 1.", severity: "error" });
    }
    if (quest.objectives.length === 0) {
      issues.push({ code: "missing-objectives", path: `${path}.objectives`, message: "A quest must contain at least one objective.", severity: "error" });
    }

    const validateObjective = (objective: typeof quest.objectives[number], objectivePath: string): void => {
      if (!objective.id || !objective.target) {
        issues.push({ code: "invalid-objective", path: objectivePath, message: "Objectives require an id and target.", severity: "error" });
      }
      if (objective.quantity !== undefined && (!Number.isFinite(objective.quantity) || objective.quantity <= 0)) {
        issues.push({ code: "invalid-objective-quantity", path: `${objectivePath}.quantity`, message: "Objective quantity must be a positive finite number.", severity: "error" });
      }
      if ((objective.type === "item_obtain" || objective.type === "item_craft") && !itemIds.has(objective.target)) {
        issues.push({ code: "unsupported-item-target", path: `${objectivePath}.target`, message: `Item target ${objective.target} is not present in the validated item catalogue.`, severity: "error" });
      }
      if ((objective.type === "recipe_unlock" || objective.type === "recipe_craft") && !recipeIds.has(objective.target)) {
        issues.push({ code: "unsupported-recipe-target", path: `${objectivePath}.target`, message: `Recipe target ${objective.target} is not present in the validated recipe catalogue.`, severity: "error" });
      }
    };

    quest.objectives.forEach((objective, objectiveIndex) => validateObjective(objective, `${path}.objectives[${objectiveIndex}]`));
    quest.alternativeCompletion?.forEach((group, groupIndex) => {
      if (group.length === 0) {
        issues.push({ code: "empty-alternative", path: `${path}.alternativeCompletion[${groupIndex}]`, message: "Alternative completion groups cannot be empty.", severity: "error" });
      }
      group.forEach((objective, objectiveIndex) => validateObjective(objective, `${path}.alternativeCompletion[${groupIndex}][${objectiveIndex}]`));
    });
    quest.prerequisites.forEach((prerequisite, prerequisiteIndex) => {
      if (!questIds.has(prerequisite.questId)) {
        issues.push({ code: "missing-prerequisite", path: `${path}.prerequisites[${prerequisiteIndex}]`, message: `Prerequisite quest ${prerequisite.questId} does not exist in this document.`, severity: "error" });
      }
    });
  });

  return issues;
}
