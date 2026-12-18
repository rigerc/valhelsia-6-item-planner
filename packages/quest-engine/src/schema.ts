/** Canonical quest contracts. This package must never import a quest-mod adapter. */
export const QUEST_SCHEMA_VERSION = "1.0" as const;

export type ObjectiveType =
  | "item_obtain"
  | "item_craft"
  | "recipe_unlock"
  | "recipe_craft"
  | "technology_unlock"
  | "dimension_reach"
  | "structure_visit"
  | "entity_interact"
  | "custom";

export interface QuestObjective {
  id: string;
  type: ObjectiveType;
  target: string;
  quantity?: number;
  optional?: boolean;
  description?: string;
  evidence?: Array<{ source: string; confidence: number; locator?: string }>;
}

export interface QuestPrerequisite {
  questId: string;
  relation?: "all" | "any";
}

export interface QuestReward {
  type: "item" | "experience" | "command" | "loot_table" | "custom";
  target: string;
  quantity?: number;
}

export interface CanonicalQuest {
  id: string;
  title: string;
  description?: string;
  chapterId?: string;
  category?: string;
  progressionStage?: string;
  difficulty?: "trivial" | "easy" | "normal" | "hard" | "expert";
  objectives: QuestObjective[];
  prerequisites: QuestPrerequisite[];
  alternativeCompletion?: QuestObjective[][];
  rewards: QuestReward[];
  compatibility: { modpackId: string; minecraftVersion: string };
  metadata: {
    generation: "manual" | "derived" | "generated";
    confidence: number;
    reviewStatus: "draft" | "suggested" | "approved" | "rejected";
    evidence?: string[];
  };
}

export interface CanonicalQuestDocument {
  schemaVersion: typeof QUEST_SCHEMA_VERSION;
  quests: CanonicalQuest[];
}
