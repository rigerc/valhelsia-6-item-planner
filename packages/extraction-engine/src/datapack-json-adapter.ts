import type { KnowledgeItem, KnowledgeRecipe, SourceEvidence } from "../../knowledge-graph/src/schema";
import type { ExtractionDiagnostic } from "./schema";

export interface DatapackFileInput {
  sourceId: string;
  packPath: string;
  files: Record<string, string>;
}
export interface DatapackTagDefinition {
  id: string;
  values: Array<{ id: string; required: boolean; tag: boolean }>;
  replace: boolean;
  target: "item" | "block";
  evidence: SourceEvidence[];
}
export interface DatapackJsonDefinition {
  id: string;
  kind: "loot-table" | "advancement";
  definition: Record<string, unknown>;
  evidence: SourceEvidence[];
}
export interface DatapackExtractionResult {
  items: KnowledgeItem[];
  recipes: KnowledgeRecipe[];
  tags: DatapackTagDefinition[];
  lootTables: DatapackJsonDefinition[];
  advancements: DatapackJsonDefinition[];
  evidence: SourceEvidence[];
  diagnostics: ExtractionDiagnostic[];
}
type JsonRecord = Record<string, unknown>;
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text: string): JsonRecord | undefined {
  try { const parsed: unknown = JSON.parse(text); return isRecord(parsed) ? parsed : undefined; } catch { return undefined; }
}
function resourceId(namespace: string, value: string): string {
  return value.includes(":") ? value : namespace + ":" + value;
}
function evidence(sourceId: string, packPath: string, filePath: string, confidence = 1): SourceEvidence {
  return { source: sourceId, locator: packPath + "!" + filePath, confidence };
}
interface IngredientChoice { id: string; tag: boolean; }
function parseIngredient(value: unknown, namespace: string): IngredientChoice[] {
  if (Array.isArray(value)) return value.flatMap((entry) => parseIngredient(entry, namespace));
  if (typeof value === "string") {
    const isTag = value.startsWith("#");
    return [{ id: (isTag ? "#" : "") + resourceId(namespace, isTag ? value.slice(1) : value), tag: isTag }];
  }
  if (!isRecord(value)) return [];
  const item = typeof value.item === "string" ? value.item : undefined;
  const tag = typeof value.tag === "string" ? value.tag : undefined;
  const many = Array.isArray(value.items) ? value.items.filter((entry): entry is string => typeof entry === "string") : [];
  if (item) return [{ id: resourceId(namespace, item), tag: false }];
  if (tag) return [{ id: "#" + resourceId(namespace, tag), tag: true }];
  return many.map((rawId) => {
    const isTag = rawId.startsWith("#");
    return { id: (isTag ? "#" : "") + resourceId(namespace, isTag ? rawId.slice(1) : rawId), tag: isTag };
  });
}
function parseOutput(value: unknown, namespace: string): { id: string; quantity: number }[] {
  if (Array.isArray(value)) return value.flatMap((entry) => parseOutput(entry, namespace));
  if (typeof value === "string") return [{ id: resourceId(namespace, value), quantity: 1 }];
  if (!isRecord(value)) return [];
  const id = typeof value.id === "string" ? value.id : typeof value.item === "string" ? value.item : undefined;
  if (!id) return [];
  const count = typeof value.count === "number" && Number.isFinite(value.count) && value.count > 0 ? value.count : 1;
  return [{ id: resourceId(namespace, id), quantity: count }];
}
function addUnknownItem(items: Map<string, KnowledgeItem>, id: string, sourceEvidence: SourceEvidence): void {
  if (items.has(id) || id.startsWith("#")) return;
  const namespace = id.split(":")[0] || "minecraft";
  items.set(id, { id, kind: "unknown", namespace, modId: namespace, tags: [], evidence: [{ ...sourceEvidence, confidence: Math.min(sourceEvidence.confidence, 0.65) }] });
}
function addTagNode(items: Map<string, KnowledgeItem>, id: string, sourceEvidence: SourceEvidence): void {
  if (items.has(id)) return;
  const resource = id.slice(1);
  const namespace = resource.split(":")[0] || "minecraft";
  items.set(id, { id, kind: "tag", namespace, modId: namespace, tags: [], evidence: [{ ...sourceEvidence }] });
}

/** Extracts standard data-pack JSON resources without depending on a filesystem or ZIP API. */
export function extractDatapackFiles(packs: DatapackFileInput[]): DatapackExtractionResult {
  const items = new Map<string, KnowledgeItem>();
  const recipes = new Map<string, KnowledgeRecipe>();
  const tags = new Map<string, DatapackTagDefinition>();
  const lootTables = new Map<string, DatapackJsonDefinition>();
  const advancements = new Map<string, DatapackJsonDefinition>();
  const evidenceRecords: SourceEvidence[] = [];
  const diagnostics: ExtractionDiagnostic[] = [];

  for (const pack of packs) {
    for (const [filePath, text] of Object.entries(pack.files).sort(([a], [b]) => a.localeCompare(b))) {
      const tagMatch = filePath.match(/^data\/([^/]+)\/tags\/(items|item|blocks|block)\/(.+)\.json$/);
      const recipeMatch = filePath.match(/^data\/([^/]+)\/recipes?\/(.+)\.json$/);
      const lootMatch = filePath.match(/^data\/([^/]+)\/loot_tables\/(.+)\.json$/);
      const advancementMatch = filePath.match(/^data\/([^/]+)\/advancements\/(.+)\.json$/);
      if (!tagMatch && !recipeMatch && !lootMatch && !advancementMatch) continue;
      const parsed = parseRecord(text);
      if (!parsed) {
        diagnostics.push({ code: "invalid-datapack-json", message: "Invalid JSON in " + filePath + ".", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
        continue;
      }
      const sourceEvidence = evidence(pack.sourceId, pack.packPath, filePath);
      evidenceRecords.push(sourceEvidence);

      if (tagMatch) {
        const id = "#" + tagMatch[1] + ":" + tagMatch[3];
        const rawValues = Array.isArray(parsed.values) ? parsed.values : [];
        const values: DatapackTagDefinition["values"] = [];
        for (const rawValue of rawValues) {
          const valueRecord = isRecord(rawValue) ? rawValue : undefined;
          const rawId = typeof rawValue === "string" ? rawValue : valueRecord && typeof valueRecord.id === "string" ? valueRecord.id : undefined;
          if (!rawId) {
            diagnostics.push({ code: "invalid-tag-entry", message: "A tag entry has no resource identifier in " + filePath + ".", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
            continue;
          }
          const isTag = rawId.startsWith("#");
          const valueId = (isTag ? "#" : "") + resourceId(tagMatch[1], isTag ? rawId.slice(1) : rawId);
          values.push({ id: valueId, tag: isTag, required: valueRecord?.required !== false });
          if (isTag) addTagNode(items, valueId, sourceEvidence);
          else addUnknownItem(items, valueId, sourceEvidence);
        }
        const definition: DatapackTagDefinition = { id, values, replace: parsed.replace === true, target: tagMatch[2] === "blocks" || tagMatch[2] === "block" ? "block" : "item", evidence: [{ ...sourceEvidence }] };
        const existing = tags.get(id);
        if (existing) {
          diagnostics.push({ code: "duplicate-datapack-tag", message: "Tag " + id + " is defined by multiple datapack files; the later definition is retained with replacement semantics preserved.", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
          tags.set(id, { ...definition, values: definition.replace ? values : [...existing.values, ...values], evidence: [...existing.evidence, sourceEvidence] });
        } else tags.set(id, definition);
        addTagNode(items, id, sourceEvidence);
        continue;
      }

      if (recipeMatch) {
        const namespace = recipeMatch[1];
        const id = namespace + ":" + recipeMatch[2];
        const type = typeof parsed.type === "string" ? parsed.type : undefined;
        if (!type) {
          diagnostics.push({ code: "recipe-type-missing", message: "Recipe " + id + " has no serializer type and was skipped.", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
          continue;
        }
        const ingredientValues: Array<{ value: unknown; quantity: number }> = [];
        if (Array.isArray(parsed.ingredients)) {
          ingredientValues.push(...parsed.ingredients.map((value) => ({ value, quantity: 1 })));
        } else if (isRecord(parsed.key)) {
          const counts = new Map<string, number>();
          if (Array.isArray(parsed.pattern)) {
            for (const row of parsed.pattern) if (typeof row === "string") {
              for (const symbol of row.split("")) if (symbol !== " ") counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
            }
          }
          for (const [symbol, value] of Object.entries(parsed.key)) {
            ingredientValues.push({ value, quantity: Math.max(1, counts.get(symbol) ?? 1) });
          }
        }
        const inputs = ingredientValues.flatMap(({ value, quantity }) => {
          const choices = parseIngredient(value, namespace);
          if (choices.length === 0) return [];
          const primary = choices[0];
          return [{
            id: primary.id,
            quantity,
            ...(primary.tag ? { isTag: true } : {}),
            ...(choices.length > 1 ? { alternatives: choices.slice(1).map((choice) => choice.id) } : {}),
          }];
        });
        const rawResult = parsed.result ?? parsed.results;
        const outputs = parseOutput(rawResult, namespace);
        if (outputs.length === 0) {
          diagnostics.push({ code: "recipe-output-missing", message: "Recipe " + id + " has no statically declared result; it is retained as a diagnostic but not emitted as a craftable recipe.", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
          continue;
        }
        if (inputs.length === 0) {
          diagnostics.push({ code: "recipe-inputs-missing", message: "Recipe " + id + " has no statically recognized ingredients.", severity: "info", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
        }
        for (const ingredient of inputs) {
          if (ingredient.isTag) addTagNode(items, ingredient.id, sourceEvidence);
          else addUnknownItem(items, ingredient.id, sourceEvidence);
          for (const alternative of ingredient.alternatives ?? []) {
            if (alternative.startsWith("#")) addTagNode(items, alternative, sourceEvidence);
            else addUnknownItem(items, alternative, sourceEvidence);
          }
        }
        for (const output of outputs) addUnknownItem(items, output.id, sourceEvidence);
        const recipe: KnowledgeRecipe = {
          id, type, inputs,
          outputs: outputs.map((entry) => ({ id: entry.id, quantity: entry.quantity })),
          evidence: [{ ...sourceEvidence }],
        };
        if (recipes.has(id)) diagnostics.push({ code: "duplicate-datapack-recipe", message: "Duplicate recipe identifier " + id + "; the first definition is retained.", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
        else recipes.set(id, recipe);
        continue;
      }

      const isLoot = Boolean(lootMatch);
      const match = lootMatch ?? advancementMatch;
      if (match) {
        const id = match[1] + ":" + match[2];
        const definition: DatapackJsonDefinition = { id, kind: isLoot ? "loot-table" : "advancement", definition: parsed, evidence: [{ ...sourceEvidence }] };
        const target = isLoot ? lootTables : advancements;
        if (target.has(id)) diagnostics.push({ code: "duplicate-datapack-definition", message: "Duplicate " + definition.kind + " identifier " + id + "; the first definition is retained.", severity: "warning", sourceId: pack.sourceId, locator: pack.packPath + "!" + filePath });
        else target.set(id, definition);
      }
    }
  }

  for (const tag of tags.values()) {
    for (const value of tag.values) {
      if (!value.tag) {
        const item = items.get(value.id);
        if (item && !item.tags.includes(tag.id)) item.tags.push(tag.id);
      }
    }
  }
  return {
    items: [...items.values()].sort((a, b) => a.id.localeCompare(b.id)),
    recipes: [...recipes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    tags: [...tags.values()].sort((a, b) => a.id.localeCompare(b.id)),
    lootTables: [...lootTables.values()].sort((a, b) => a.id.localeCompare(b.id)),
    advancements: [...advancements.values()].sort((a, b) => a.id.localeCompare(b.id)),
    evidence: evidenceRecords,
    diagnostics,
  };
}
