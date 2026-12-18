import type { ExtractionContext, ExtractionDiagnostic, ExtractionResult, ExtractionRun } from "./schema";
import { EXTRACTION_ENGINE_VERSION } from "./schema";
import { ExtractionAdapterRegistry } from "./registry";

export async function runExtraction(
  registry: ExtractionAdapterRegistry,
  context: ExtractionContext,
  now: () => Date = () => new Date(),
): Promise<ExtractionRun> {
  if (context.sources.length === 0) {
    throw new Error("At least one extraction source is required.");
  }

  const startedAt = now().toISOString();
  const results: ExtractionResult[] = [];

  for (const source of context.sources) {
    const adapter = registry.resolve(source);
    results.push(await adapter.extract(source, context));
  }

  const identities = new Set(results.map(({ modpack }) => JSON.stringify({
    id: modpack.id,
    minecraftVersion: modpack.minecraftVersion,
    loader: modpack.loader,
    mods: [...modpack.mods].sort((a, b) => a.id.localeCompare(b.id) || (a.version ?? "").localeCompare(b.version ?? "")),
  })));
  if (identities.size > 1) {
    throw new Error("Extraction sources describe different modpack identities; refusing to merge datasets.");
  }

  const first = results[0];
  if (!first) {
    throw new Error("Extraction produced no results.");
  }

  const itemById = new Map(first.items.map((item) => [item.id, item] as const));
  const recipeById = new Map(first.recipes.map((recipe) => [recipe.id, recipe] as const));
  const diagnostics: ExtractionDiagnostic[] = [];

  for (const result of results) {
    for (const item of result.items) {
      const existing = itemById.get(item.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(item)) {
        diagnostics.push({
          code: "conflicting-item-definition",
          message: `Multiple sources provide different definitions for ${item.id}; the first definition was retained.`,
          severity: "warning",
          sourceId: context.sources[results.indexOf(result)]?.id,
        });
        continue;
      }
      itemById.set(item.id, item);
    }
    for (const recipe of result.recipes) {
      const existing = recipeById.get(recipe.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(recipe)) {
        diagnostics.push({
          code: "conflicting-recipe-definition",
          message: `Multiple sources provide different definitions for recipe ${recipe.id}; the first definition was retained.`,
          severity: "warning",
          sourceId: context.sources[results.indexOf(result)]?.id,
        });
        continue;
      }
      recipeById.set(recipe.id, recipe);
    }
    diagnostics.push(...result.diagnostics);
  }

  const completedAt = now().toISOString();
  return {
    engineVersion: EXTRACTION_ENGINE_VERSION,
    startedAt,
    completedAt,
    result: {
      modpack: first.modpack,
      items: [...itemById.values()],
      recipes: [...recipeById.values()],
      evidence: results.flatMap(({ evidence }) => evidence),
      diagnostics,
    },
  };
}
