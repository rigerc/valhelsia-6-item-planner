import { normalizeItem, normalizeRecipe } from "../../knowledge-graph/src/normalize";
import type { LegacyItemInput, LegacyRecipeInput } from "../../knowledge-graph/src/normalize";
import type { KnowledgeItem, SourceEvidence } from "../../knowledge-graph/src/schema";
import type {
  ExtractionAdapter,
  ExtractionContext,
  ExtractionDiagnostic,
  ExtractionResult,
  ExtractionSource,
} from "./schema";

type JsonRecord = Record<string, unknown>;

function parseJson<T>(text: string, label: string): T {
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to parse ${label}: ${detail}`);
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLegacyItem(value: unknown): value is LegacyItemInput {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.name === "string"
    && typeof value.mod === "string"
    && (value.tags === undefined || (Array.isArray(value.tags) && value.tags.every((tag) => typeof tag === "string")));
}

function isLegacyRecipe(value: unknown): value is LegacyRecipeInput {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.type !== "string") return false;
  const validIngredients = (entries: unknown): boolean => Array.isArray(entries)
    && entries.every((entry) => isRecord(entry)
      && typeof entry.item === "string"
      && typeof entry.count === "number"
      && (entry.alternatives === undefined || (Array.isArray(entry.alternatives) && entry.alternatives.every((alternative) => typeof alternative === "string"))));
  return validIngredients(value.inputs)
    && validIngredients(value.outputs)
    && (value.machine === undefined || typeof value.machine === "string");
}

function fingerprintRecipe(recipe: LegacyRecipeInput): string {
  const serialized = JSON.stringify({
    type: recipe.type,
    machine: recipe.machine ?? null,
    inputs: recipe.inputs,
    outputs: recipe.outputs,
  });
  let hash = 2166136261;
  for (let index = 0; index < serialized.length; index += 1) {
    hash = Math.imul(hash ^ serialized.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(36);
}

export class PlannerJsonAdapter implements ExtractionAdapter {
  readonly id = "planner-json";
  readonly version = "1.0";

  supports(source: ExtractionSource): boolean {
    return source.kind === "directory" && source.format === "planner-json-v1";
  }

  async extract(source: ExtractionSource, context: ExtractionContext): Promise<ExtractionResult> {
    const readText = context.readText;
    if (!readText) {
      throw new Error("PlannerJsonAdapter requires context.readText to be provided by the host application.");
    }
    const modpackIdentity = context.modpackIdentity;
    if (!modpackIdentity) {
      throw new Error("PlannerJsonAdapter requires explicit modpackIdentity metadata; it will not infer pack or loader versions.");
    }

    const [itemsText, recipesText, tagsText] = await Promise.all([
      readText(source, "items.json"),
      readText(source, "recipes.json"),
      readText(source, "tags.json"),
    ]);

    const rawItems = parseJson<unknown>(itemsText, "items.json");
    const rawRecipes = parseJson<unknown>(recipesText, "recipes.json");
    const rawTags = parseJson<unknown>(tagsText, "tags.json");
    if (!Array.isArray(rawItems)) throw new Error("items.json must contain a JSON array.");
    if (!Array.isArray(rawRecipes)) throw new Error("recipes.json must contain a JSON array.");
    if (!isRecord(rawTags)) throw new Error("tags.json must contain a JSON object.");

    const diagnostics: ExtractionDiagnostic[] = [];
    const itemTags = new Map<string, string[]>();
    const validTags = new Map<string, string[]>();

    for (const [tagId, members] of Object.entries(rawTags)) {
      if (!tagId.startsWith("#") || !Array.isArray(members) || !members.every((member) => typeof member === "string")) {
        diagnostics.push({
          code: "invalid-tag-definition",
          message: `Ignored malformed tag definition "${tagId}".`,
          severity: "warning",
          sourceId: source.id,
          locator: "tags.json",
        });
        continue;
      }
      validTags.set(tagId, members as string[]);
      for (const member of members as string[]) {
        const tags = itemTags.get(member) ?? [];
        tags.push(tagId);
        itemTags.set(member, tags);
      }
    }

    const evidence = (file: string): SourceEvidence => ({
      source: source.id,
      locator: `${source.location.replace(/\/$/, "")}/${file}`,
      confidence: 1,
    });

    const items = rawItems.flatMap((entry, index) => {
      if (!isLegacyItem(entry)) {
        diagnostics.push({
          code: "invalid-item-record",
          message: `Ignored malformed item record at index ${index}.`,
          severity: "warning",
          sourceId: source.id,
          locator: `items.json[${index}]`,
        });
        return [];
      }
      return [normalizeItem({ ...entry, tags: [...new Set(itemTags.get(entry.id) ?? entry.tags ?? [])] }, evidence(`items.json[${index}]`))];
    });

    const itemsById = new Map(items.map((item) => [item.id, item] as const));
    const missingTagMembers = new Set<string>();
    for (const members of validTags.values()) {
      for (const member of members) {
        if (!itemsById.has(member)) missingTagMembers.add(member);
      }
    }

    // The exported item catalogue is recipe-oriented and omits many tag-only members.
    // Preserve those references as explicit unknown entities instead of dropping them.
    for (const id of missingTagMembers) {
      const namespace = id.split(":")[0] || "minecraft";
      const placeholder: KnowledgeItem = {
        id,
        kind: "unknown",
        namespace,
        modId: namespace,
        tags: [...new Set(itemTags.get(id) ?? [])],
        evidence: [{
          source: source.id,
          locator: "tags.json",
          confidence: 0.6,
        }],
      };
      itemsById.set(id, placeholder);
    }

    if (missingTagMembers.size > 0) {
      diagnostics.push({
        code: "tag-members-added-as-placeholders",
        message: `Added ${missingTagMembers.size} unknown item placeholders for tag members absent from items.json.`,
        severity: "info",
        sourceId: source.id,
        locator: "tags.json",
      });
    }

    const recipeFingerprints = new Map<string, number>();
    const recipes = rawRecipes.flatMap((entry, index) => {
      if (!isLegacyRecipe(entry)) {
        diagnostics.push({
          code: "invalid-recipe-record",
          message: `Ignored malformed recipe record at index ${index}.`,
          severity: "warning",
          sourceId: source.id,
          locator: `recipes.json[${index}]`,
        });
        return [];
      }
      const fingerprint = fingerprintRecipe(entry);
      const baseId = `${entry.id}#${fingerprint}`;
      const occurrence = recipeFingerprints.get(baseId) ?? 0;
      recipeFingerprints.set(baseId, occurrence + 1);
      const canonicalId = occurrence === 0 ? baseId : `${baseId}-${occurrence + 1}`;
      return [normalizeRecipe({ ...entry, canonicalId }, evidence(`recipes.json[${index}]`))];
    });

    return {
      modpack: modpackIdentity,
      items: [...itemsById.values()],
      recipes,
      evidence: [evidence("items.json"), evidence("recipes.json"), evidence("tags.json")],
      diagnostics,
    };
  }
}
