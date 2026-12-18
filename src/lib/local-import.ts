import { discoverQuestOpportunities } from "../../packages/quest-engine/src/opportunities";
import { inferProgression } from "../../packages/knowledge-graph/src/progression";
import { normalizeItem, normalizeRecipe, type LegacyItemInput, type LegacyRecipeInput } from "../../packages/knowledge-graph/src/normalize";
import type { KnowledgeDataset, ModpackIdentity, SourceEvidence } from "../../packages/knowledge-graph/src/schema";
import type { PlannerData } from "./dataset";

export interface LocalImportResult {
  data: PlannerData;
  folderName: string;
  sourceType: "installed-instance" | "modpack-source" | "generic-folder";
  manifestType: "curseforge" | "modrinth" | "none";
  jarCount: number;
  datapackJsonCount: number;
  usedLocalDataset: boolean;
  notes: string[];
}

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);
const basename = (path: string) => path.split("/").pop() ?? path;

function identityFromManifest(text: string, fileName: string, fallback: ModpackIdentity): { identity: ModpackIdentity; type: LocalImportResult["manifestType"] } {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error(`The selected folder contains an invalid ${fileName}.`); }
  if (!isRecord(parsed)) throw new Error(`${fileName} must contain a JSON object.`);
  if (fileName === "manifest.json" && Array.isArray(parsed.files) && isRecord(parsed.minecraft)) {
    const mc = parsed.minecraft;
    const loaders = Array.isArray(mc.modLoaders) ? mc.modLoaders : [];
    const primary = loaders.find((entry) => isRecord(entry) && typeof entry.id === "string" && entry.primary !== false);
    const loaderValue = isRecord(primary) ? primary.id as string : fallback.loader.id;
    const separator = loaderValue.indexOf("-");
    return {
      type: "curseforge",
      identity: {
        id: String(parsed.name ?? fallback.id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : fallback.name,
        minecraftVersion: typeof mc.version === "string" ? mc.version : fallback.minecraftVersion,
        loader: { id: (separator < 0 ? loaderValue : loaderValue.slice(0, separator)).toLowerCase(), ...(separator < 0 ? {} : { version: loaderValue.slice(separator + 1) }) },
        mods: fallback.mods,
      },
    };
  }
  if (fileName === "modrinth.index.json" && parsed.formatVersion === 1 && isRecord(parsed.dependencies)) {
    const dependencies = parsed.dependencies;
    const loaderKey = ["forge", "neoforge", "fabric-loader", "quilt-loader"].find((key) => typeof dependencies[key] === "string");
    const loaderId = loaderKey === "fabric-loader" ? "fabric" : loaderKey === "quilt-loader" ? "quilt" : loaderKey ?? fallback.loader.id;
    return {
      type: "modrinth",
      identity: {
        id: String(parsed.name ?? fallback.id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : fallback.name,
        minecraftVersion: typeof dependencies.minecraft === "string" ? dependencies.minecraft : fallback.minecraftVersion,
        loader: { id: loaderId, ...(loaderKey ? { version: dependencies[loaderKey] as string } : {}) },
        mods: fallback.mods,
      },
    };
  }
  throw new Error(`${fileName} is not a supported CurseForge or Modrinth modpack manifest.`);
}

async function readJsonFile<T>(file: File, label: string): Promise<T> {
  if (file.size > 50 * 1024 * 1024) throw new Error(`${label} exceeds the 50 MB import limit.`);
  try { return JSON.parse(await file.text()) as T; }
  catch (error) { throw new Error(`Unable to read ${label}: ${error instanceof Error ? error.message : String(error)}`); }
}

function createDataset(itemsInput: unknown, recipesInput: unknown, tagsInput: unknown, identity: ModpackIdentity): KnowledgeDataset {
  if (!Array.isArray(itemsInput) || !Array.isArray(recipesInput) || !isRecord(tagsInput)) {
    throw new Error("Local items.json, recipes.json, and tags.json must contain an array, array, and object respectively.");
  }
  const tagsByItem = new Map<string, string[]>();
  for (const [tag, members] of Object.entries(tagsInput)) {
    if (!Array.isArray(members) || !members.every((member) => typeof member === "string")) continue;
    for (const id of members as string[]) tagsByItem.set(id, [...(tagsByItem.get(id) ?? []), tag]);
  }
  const evidence = (locator: string): SourceEvidence => ({ source: "local-folder-import", locator, confidence: 1 });
  const items = itemsInput.filter((entry): entry is LegacyItemInput => isRecord(entry) && typeof entry.id === "string" && typeof entry.name === "string" && typeof entry.mod === "string")
    .map((item) => normalizeItem({ ...item, tags: [...new Set([...(item.tags ?? []), ...(tagsByItem.get(item.id) ?? [])])] }, evidence("items.json")));
  const itemIds = new Set(items.map((item) => item.id));
  for (const id of tagsByItem.keys()) {
    if (itemIds.has(id)) continue;
    const namespace = id.split(":")[0] || "minecraft";
    items.push({ id, kind: "unknown", namespace, modId: namespace, tags: tagsByItem.get(id) ?? [], evidence: [evidence("tags.json")] });
  }
  const recipes = recipesInput.filter((entry): entry is LegacyRecipeInput => isRecord(entry) && typeof entry.id === "string" && typeof entry.type === "string" && Array.isArray(entry.inputs) && Array.isArray(entry.outputs))
    .map((recipe, index) => normalizeRecipe({ ...recipe, canonicalId: `${recipe.id}#local-${index}` }, evidence("recipes.json")));
  if (items.length === 0 || recipes.length === 0) throw new Error("The selected planner dataset has no valid item or recipe records.");
  return { schemaVersion: "1.0", modpack: identity, items, recipes, generatedAt: new Date().toISOString() };
}

/** Imports a user-selected directory; browser security requires explicit folder selection. */
export async function importLocalModpack(selectedFiles: FileList | File[], current: PlannerData): Promise<LocalImportResult> {
  const files = Array.from(selectedFiles);
  if (!files.length) throw new Error("No files were selected.");
  const paths = files.map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  const firstPath = paths[0]!.path;
  const folderName = firstPath.includes("/") ? firstPath.split("/")[0]! : "Selected folder";
  const findFile = (name: string) => paths.find((entry) => basename(entry.path) === name);
  const manifest = findFile("manifest.json") ?? findFile("modrinth.index.json");
  let identity = current.dataset.modpack;
  let manifestType: LocalImportResult["manifestType"] = "none";
  if (manifest) {
    const found = identityFromManifest(await manifest.file.text(), basename(manifest.path), identity);
    identity = found.identity;
    manifestType = found.type;
  }
  const jarFiles = paths.filter(({ path }) => path.split("/").some((part) => part.toLowerCase() === "mods") && path.toLowerCase().endsWith(".jar"));
  const datapackFiles = paths.filter(({ path }) => /\/data\/[^/]+\/(recipes?|tags|loot_tables|advancements)\/.+\.json$/i.test(`/${path.replace(/\\/g, "/")}`));
  const itemFile = findFile("items.json");
  const recipeFile = findFile("recipes.json");
  const tagsFile = findFile("tags.json");
  const notes: string[] = [];
  let data = current;
  let usedLocalDataset = false;
  if (itemFile && recipeFile && tagsFile) {
    const [rawItems, rawRecipes, rawTags] = await Promise.all([
      readJsonFile<unknown>(itemFile.file, itemFile.path),
      readJsonFile<unknown>(recipeFile.file, recipeFile.path),
      readJsonFile<unknown>(tagsFile.file, tagsFile.path),
    ]);
    const dataset = createDataset(rawItems, rawRecipes, rawTags, identity);
    const progression = inferProgression(dataset);
    data = {
      dataset,
      progression,
      opportunities: discoverQuestOpportunities(dataset, progression),
      iconIndex: current.iconIndex,
    };
    usedLocalDataset = true;
  } else {
    data = {
      ...current,
      dataset: { ...current.dataset, modpack: identity },
    };
    notes.push("No complete items.json + recipes.json + tags.json export was found. The existing catalogue remains loaded; only the selected pack identity was applied.");
  }
  if (jarFiles.length) notes.push(`${jarFiles.length} mod JAR file(s) detected by filename. JAR metadata is not inspected by the browser importer.`);
  if (datapackFiles.length) notes.push(`${datapackFiles.length} datapack JSON file(s) detected. Datapack recipes and tags are not yet merged into the catalogue.`);
  if (manifestType === "none") notes.push("No supported CurseForge or Modrinth manifest was found; the pack identity remains the current planner identity.");
  const sourceType = jarFiles.length > 0 ? "installed-instance" : manifestType !== "none" ? "modpack-source" : "generic-folder";
  return { data, folderName, sourceType, manifestType, jarCount: jarFiles.length, datapackJsonCount: datapackFiles.length, usedLocalDataset, notes };
}
