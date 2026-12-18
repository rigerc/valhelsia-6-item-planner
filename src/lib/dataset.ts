import { normalizeItem, normalizeRecipe } from "../../packages/knowledge-graph/src/normalize";
import type { KnowledgeDataset, KnowledgeItem, SourceEvidence } from "../../packages/knowledge-graph/src/schema";
import { inferProgression } from "../../packages/knowledge-graph/src/progression";
import { discoverQuestOpportunities } from "../../packages/quest-engine/src/opportunities";

interface LegacyItem { id: string; name: string; mod: string; tags?: string[] }
interface LegacyIngredient { item: string; count: number; alternatives?: string[] }
interface LegacyRecipe { id: string; type: string; machine?: string; inputs: LegacyIngredient[]; outputs: LegacyIngredient[] }
export interface PlannerData {
  dataset: KnowledgeDataset;
  progression: ReturnType<typeof inferProgression>;
  opportunities: ReturnType<typeof discoverQuestOpportunities>;
  iconIndex: Record<string, string>;
}

function fingerprint(recipe: LegacyRecipe): string {
  const serialized = JSON.stringify({ type: recipe.type, machine: recipe.machine ?? null, inputs: recipe.inputs, outputs: recipe.outputs });
  let hash = 2166136261;
  for (let i = 0; i < serialized.length; i += 1) hash = Math.imul(hash ^ serialized.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

export async function loadPlannerData(): Promise<PlannerData> {
  const [rawItems, rawRecipes, rawTags, iconIndex] = await Promise.all([
    fetch("/items.json").then(check).then((r) => r.json() as Promise<LegacyItem[]>),
    fetch("/recipes.json").then(check).then((r) => r.json() as Promise<LegacyRecipe[]>),
    fetch("/tags.json").then(check).then((r) => r.json() as Promise<Record<string, string[]>>),
    fetch("/icon-index.json").then(check).then((r) => r.json() as Promise<Record<string, string>>),
  ]);

  const tagsByItem = new Map<string, string[]>();
  for (const [tag, members] of Object.entries(rawTags)) {
    if (!Array.isArray(members)) continue;
    for (const id of members) {
      const tags = tagsByItem.get(id) ?? [];
      tags.push(tag);
      tagsByItem.set(id, tags);
    }
  }

  const evidence = (locator: string): SourceEvidence => ({ source: "valhelsia-6-export", locator, confidence: 1 });
  const items = rawItems.map((item, index) => normalizeItem(
    { ...item, tags: [...new Set([...(item.tags ?? []), ...(tagsByItem.get(item.id) ?? [])])] },
    evidence(`items.json[${index}]`),
  ));
  const itemIds = new Set(items.map((item) => item.id));
  const tagMembers = new Set(Object.values(rawTags).flat());
  for (const id of tagMembers) {
    if (itemIds.has(id)) continue;
    const namespace = id.split(":")[0] || "minecraft";
    const placeholder: KnowledgeItem = {
      id, kind: "unknown", namespace, modId: namespace,
      tags: [...new Set(tagsByItem.get(id) ?? [])],
      evidence: [evidence("tags.json")],
    };
    items.push(placeholder);
    itemIds.add(id);
  }

  const occurrences = new Map<string, number>();
  const recipes = rawRecipes.map((recipe, index) => {
    const baseId = `${recipe.id}#${fingerprint(recipe)}`;
    const occurrence = occurrences.get(baseId) ?? 0;
    occurrences.set(baseId, occurrence + 1);
    const canonicalId = occurrence === 0 ? baseId : `${baseId}-${occurrence + 1}`;
    return normalizeRecipe({ ...recipe, canonicalId }, evidence(`recipes.json[${index}]`));
  });

  const dataset: KnowledgeDataset = {
    schemaVersion: "1.0",
    modpack: {
      id: "valhelsia-6",
      name: "Valhelsia 6",
      minecraftVersion: "1.20.1",
      loader: { id: "forge" },
      mods: [],
    },
    items,
    recipes,
    generatedAt: new Date().toISOString(),
  };
  const progression = inferProgression(dataset);
  const opportunities = discoverQuestOpportunities(dataset, progression);
  return { dataset, progression, opportunities, iconIndex };
}

function check(response: Response): Response {
  if (!response.ok) throw new Error(`Could not load ${response.url}: HTTP ${response.status}`);
  return response;
}
