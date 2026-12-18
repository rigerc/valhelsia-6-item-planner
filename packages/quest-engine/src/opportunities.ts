import { inferProgression } from "../../knowledge-graph/src/progression";
import type { ProgressionGraph, ProgressionTransition } from "../../knowledge-graph/src/progression";
import type { KnowledgeDataset } from "../../knowledge-graph/src/schema";
import type { CanonicalQuest, QuestObjective } from "./schema";

export const QUEST_OPPORTUNITY_VERSION = "1.0" as const;

export interface QuestOpportunityDiagnostic {
  code: "unknown-stage" | "missing-item" | "missing-recipe";
  severity: "warning" | "info";
  target: string;
  message: string;
}

export interface QuestOpportunityDiscovery {
  schemaVersion: typeof QUEST_OPPORTUNITY_VERSION;
  modpackId: string;
  quests: CanonicalQuest[];
  diagnostics: QuestOpportunityDiagnostic[];
}

/**
 * Derive portable quest candidates from a normalized dataset and its progression
 * graph. No quest-mod format, runtime, or adapter is consulted.
 *
 * One candidate is emitted per craftable output item. Each producing recipe is
 * represented as an alternative completion path, so multiple production routes
 * never become accidental AND requirements.
 */
export function discoverQuestOpportunities(
  dataset: KnowledgeDataset,
  progression: ProgressionGraph = inferProgression(dataset),
): QuestOpportunityDiscovery {
  if (progression.modpackId !== dataset.modpack.id) {
    throw new Error("Progression graph and knowledge dataset must describe the same modpack.");
  }

  const itemById = new Map(dataset.items.map((item) => [item.id, item] as const));
  const nodeById = new Map(progression.nodes.map((node) => [node.itemId, node] as const));
  const recipeIds = new Set(dataset.recipes.map((recipe) => recipe.id));
  const transitionsByOutput = new Map<string, ProgressionTransition[]>();
  for (const transition of progression.transitions) {
    const group = transitionsByOutput.get(transition.outputItemId) ?? [];
    group.push(transition);
    transitionsByOutput.set(transition.outputItemId, group);
  }

  const diagnostics: QuestOpportunityDiagnostic[] = [];
  const quests: CanonicalQuest[] = [];

  for (const [outputId, transitions] of [...transitionsByOutput.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const item = itemById.get(outputId);
    if (!item || item.kind === "unknown" || item.kind === "tag") {
      diagnostics.push({
        code: "missing-item",
        severity: "warning",
        target: outputId,
        message: `Skipped quest opportunity for ${outputId}: no validated item definition exists.`,
      });
      continue;
    }

    const node = nodeById.get(outputId);
    if (!node || node.stage === null) {
      diagnostics.push({
        code: "unknown-stage",
        severity: "warning",
        target: outputId,
        message: `Skipped quest opportunity for ${outputId}: progression stage is unknown.`,
      });
      continue;
    }

    const viable = transitions
      .filter((transition) => recipeIds.has(transition.recipeId))
      .sort((a, b) => b.confidence - a.confidence || a.recipeId.localeCompare(b.recipeId));
    if (viable.length === 0) {
      diagnostics.push({
        code: "missing-recipe",
        severity: "warning",
        target: outputId,
        message: `Skipped quest opportunity for ${outputId}: no matching source recipe exists.`,
      });
      continue;
    }

    const objectivesFor = (transition: ProgressionTransition): QuestObjective[] => [
      {
        id: "craft_" + slug(outputId),
        type: "item_craft",
        target: outputId,
        quantity: 1,
        description: `Craft ${item.displayName ?? outputId} using recipe ${transition.recipeId}.`,
        evidence: transition.evidenceSources.map((source) => ({
          source,
          confidence: transition.confidence,
          locator: transition.recipeId,
        })),
      },
      {
        id: "use_recipe_" + slug(transition.recipeId),
        type: "recipe_unlock",
        target: transition.recipeId,
        description: `Use the ${transition.recipeId} production path.`,
        evidence: transition.evidenceSources.map((source) => ({
          source,
          confidence: transition.confidence,
          locator: transition.recipeId,
        })),
      },
    ];

    const primaryObjectives = objectivesFor(viable[0]!);
    const alternativeCompletion = viable.slice(1).map(objectivesFor);
    const commonDependencies = commonRequiredDependencies(viable);

    const confidence = viable.reduce((sum, transition) => sum + clamp(transition.confidence), 0) / viable.length;
    const evidence = [...new Set(viable.flatMap((transition) => transition.evidenceSources))].sort();
    const stage = node.stage;

    quests.push({
      id: questIdFor(outputId),
      title: `Craft ${item.displayName ?? outputId}`,
      description: `Produce ${item.displayName ?? outputId} through one of the supported recipes in ${dataset.modpack.name}.`,
      category: item.modId,
      progressionStage: `stage_${stage}`,
      difficulty: difficultyFor(stage, commonDependencies.length),
      objectives: primaryObjectives,
      prerequisites: [],
      ...(alternativeCompletion.length ? { alternativeCompletion } : {}),
      rewards: [],
      compatibility: {
        modpackId: dataset.modpack.id,
        minecraftVersion: dataset.modpack.minecraftVersion,
      },
      metadata: {
        generation: "derived",
        confidence,
        reviewStatus: "suggested",
        evidence,
      },
    });
  }

  const generatedQuestIds = new Set(quests.map((quest) => quest.id));
  const outputIdByQuestId = new Map([...transitionsByOutput.keys()].map((outputId) => [questIdFor(outputId), outputId] as const));
  for (const quest of quests) {
    const outputId = outputIdByQuestId.get(quest.id);
    const dependencies = commonRequiredDependencies(outputId ? transitionsByOutput.get(outputId) ?? [] : []);
    quest.prerequisites = dependencies
      .map(questIdFor)
      .filter((dependencyQuestId) => generatedQuestIds.has(dependencyQuestId))
      .map((questId) => ({ questId, relation: "all" as const }));
  }

  return {
    schemaVersion: QUEST_OPPORTUNITY_VERSION,
    modpackId: dataset.modpack.id,
    quests,
    diagnostics,
  };
}

function commonRequiredDependencies(transitions: ProgressionTransition[]): string[] {
  if (transitions.length === 0) return [];
  const first = new Set(transitions[0]!.dependencies
    .filter((dependency) => dependency.role === "required")
    .map((dependency) => dependency.itemId));
  for (const transition of transitions.slice(1)) {
    const required = new Set(transition.dependencies
      .filter((dependency) => dependency.role === "required")
      .map((dependency) => dependency.itemId));
    for (const id of first) if (!required.has(id)) first.delete(id);
  }
  return [...first].sort();
}

function questIdFor(itemId: string): string {
  return `opportunity.${itemId.replace(/[^a-zA-Z0-9_.-]+/g, ".").replace(/^\.+|\.+$/g, "")}`;
}

function slug(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.-]+/g, "_").replace(/^_+|_+$/g, "");
}

function difficultyFor(stage: number, dependencyCount: number): CanonicalQuest["difficulty"] {
  const score = stage + Math.max(0, dependencyCount - 1);
  if (score <= 0) return "easy";
  if (score <= 2) return "normal";
  if (score <= 4) return "hard";
  return "expert";
}

function clamp(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}
