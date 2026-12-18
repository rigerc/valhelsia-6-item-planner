import { normalizeItem, normalizeRecipe } from "../../knowledge-graph/src/normalize";
import type { LegacyItemInput, LegacyRecipeInput } from "../../knowledge-graph/src/normalize";
import type { SourceEvidence } from "../../knowledge-graph/src/schema";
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

export class PlannerJsonAdapter implements ExtractionAdapter {
  readonly id = "planner-json";
  readonly version = "1.0";

  supports(source: ExtractionSource): boolean {
    return source.kind === "directory" && source.format === "planner-json-v1";
  }

  async extract(source: ExtractionSource, context: ExtractionContext): Promise<ExtractionResult> {
    if (!context.readText) {
      throw new Error("PlannerJsonAdapter requires context.readText to be provided by the host application.");
    }
    if (!context.modpackIdentity) {
      throw new Error("PlannerJsonAdapter requires explicit modpackIdentity metadata; it will not infer pack or loader versions.");
    }

    const [itemsText, recipesText, tagsText] = await Promise.all([
      context.readText(source, "items.json"),
      context.readText(source, "recipes.json"),
      context.readText(source, "tags.json"),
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
      return [normalizeItem({ ...entry, tags: itemTags.get(entry.id) ?? entry.tags ?? [] }, evidence("items.json"))];
    });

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
      return [normalizeRecipe(entry, evidence("recipes.json"))];
    });

    const knownItemIds = new Set(items.map(({ id }) => id));
    for (const [tagId, members] of validTags) {
      for (const member of members) {
        if (!knownItemIds.has(member)) {
          diagnostics.push({
            code: "tag-member-not-extracted",
            message: `Tag ${tagId} references ${member}, which is absent from items.json.`,
            severity: "warning",
            sourceId: source.id,
            locator: "tags.json",
          });
        }
      }
    }

    return {
      modpack: context.modpackIdentity,
      items,
      recipes,
      evidence: [evidence("items.json"), evidence("recipes.json"), evidence("tags.json")],
      diagnostics,
    };
  }
}
