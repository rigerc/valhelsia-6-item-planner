/** Canonical, quest-system-independent modpack knowledge contracts. */
export const KNOWLEDGE_SCHEMA_VERSION = "1.0" as const;

export interface SourceEvidence {
  source: string;
  locator?: string;
  extractedAt?: string;
  confidence: number;
}

export interface ModpackIdentity {
  id: string;
  name: string;
  minecraftVersion: string;
  loader: { id: string; version?: string };
  mods: Array<{ id: string; version?: string }>;
}

export interface KnowledgeItem {
  id: string;
  kind: "item" | "block" | "fluid" | "entity" | "tag" | "machine" | "unknown";
  displayName?: string;
  namespace: string;
  modId: string;
  tags: string[];
  evidence: SourceEvidence[];
}

export interface IngredientReference {
  id: string;
  quantity: number;
  alternatives?: string[];
  isTag?: boolean;
}

export interface KnowledgeRecipe {
  id: string;
  type: string;
  machineId?: string;
  inputs: IngredientReference[];
  outputs: IngredientReference[];
  /** The primary result identifier from source formats where recipe IDs name outputs. */
  primaryOutputId?: string;
  evidence: SourceEvidence[];
}

export interface KnowledgeDataset {
  schemaVersion: typeof KNOWLEDGE_SCHEMA_VERSION;
  modpack: ModpackIdentity;
  items: KnowledgeItem[];
  recipes: KnowledgeRecipe[];
  generatedAt: string;
}
