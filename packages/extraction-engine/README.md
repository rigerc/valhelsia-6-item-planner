# Universal extraction engine

This package coordinates source-specific extraction adapters and emits the canonical knowledge-graph contracts. It does not contain Minecraft-loader, modpack-brand, or quest-system assumptions.

## Installed mod JAR metadata

`discoverInstalledMods` normalizes metadata supplied by the host from JAR entries:

- Forge: `META-INF/mods.toml`
- NeoForge: `META-INF/neoforge.mods.toml`
- Fabric: `fabric.mod.json`
- Quilt: `quilt.mod.json`

It returns a `mods` array directly assignable to `ModpackIdentity.mods`, plus richer metadata (display name, source format, archive locator, and declared dependencies), provenance, and diagnostics. Duplicate mod IDs are not silently merged: the first definition is retained and a warning identifies duplicates or version conflicts.

This parser is intentionally pure. The host must enumerate JAR files, open ZIP archives, and pass the contents of supported metadata entries as `ModJarMetadataInput`. No ZIP implementation or Node filesystem dependency is embedded in the domain package. The Forge/NeoForge TOML reader handles scalar fields and the section forms used for mod declarations and dependency tables; it is not a general-purpose TOML parser.

## Modpack metadata discovery

`discoverModpackMetadata` recognizes CurseForge `manifest.json` and Modrinth `modrinth.index.json` distribution manifests. It extracts pack name/slug, Minecraft version, and loader/version, with source evidence and diagnostics. It deliberately leaves `mods` empty: distribution project IDs and file paths are not authoritative installed mod identities. Use `discoverInstalledMods` on actual JAR metadata to populate that inventory.

## Adapter contract

Each adapter declares a stable ID and version, identifies supported source descriptors, and returns normalized items, recipes, modpack identity, provenance, and diagnostics. Adapters should parse one source format or ecosystem boundary; they should not own graph construction or quest inference.

The host supplies I/O through `ExtractionContext.readText`. This keeps the package independent of Node.js, browser APIs, archive libraries, and deployment-specific storage. The host must also supply `modpackIdentity`; the engine never guesses pack or loader versions from resource namespaces.

## Existing planner JSON adapter

`PlannerJsonAdapter` reads three files from a directory-like source:

- `items.json`: array of `{ id, name, mod }` records (optional `tags` are retained).
- `recipes.json`: array of recipes with `id`, `type`, `inputs`, and `outputs`; optional `machine`, ingredient alternatives, and counts are preserved.
- `tags.json`: object mapping tag IDs (for example `#forge:ingots/iron`) to arrays of item IDs.

The adapter expands tag membership onto item records, normalizes recipe ingredients, records row-level provenance, and reports malformed records as diagnostics. The source export has 20,187 recipe rows but uses output item IDs as recipe IDs, so multiple valid recipes can share the same source ID. The adapter creates deterministic fingerprint-based canonical recipe IDs, preserves the original value as `primaryOutputId`, and retains every recipe row. The export also omits 2,333 distinct items referenced by tags; the adapter preserves these as `unknown` item placeholders with lower-confidence tag-file evidence instead of dropping those relationships.

It skips malformed individual rows rather than discarding an otherwise readable dataset; invalid JSON or an invalid top-level shape fails the extraction. The checked-in export currently has 15,065 item records, 20,187 recipe records, and 1,957 tag definitions. Structural inspection found no malformed item or recipe rows, no invalid recipe quantities, and no unresolved recipe item references.

## Pipeline behavior

- Resolves exactly one adapter for each source.
- Rejects mixed modpack identities rather than silently combining unrelated datasets.
- Deduplicates entities by canonical ID.
- Retains the first definition when duplicate IDs conflict and emits a warning.
- Preserves extraction diagnostics and source evidence.

Filesystem discovery, archive reading, Minecraft loader manifests, and legacy application integration belong in adapters or host applications.

## Datapack JSON extraction

`extractDatapackFiles` is a pure JSON-resource extractor. It recognizes:

- Recipes under both `data/<namespace>/recipe/` and `recipes/`.
- Item tags under `data/<namespace>/tags/item/` and `tags/items/`.
- Block tags under `tags/block/` and `tags/blocks/`.
- Loot tables under `loot_tables/`.
- Advancements under `advancements/`.

Recipes are normalized to `KnowledgeRecipe`, including serializer type, ingredient counts, alternatives, tag references, and declared outputs. Tag definitions preserve values, optional-entry flags, replacement semantics, target kind, and evidence. Loot tables and advancements retain their parsed JSON definitions rather than flattening serializer-specific structures prematurely. Missing item definitions referenced by recipes or tags are represented as lower-confidence `unknown` knowledge items.

The parser deliberately skips recipes without a statically declared output (for example, dynamic/special serializers) and emits diagnostics. It does not execute datapack functions or infer runtime-generated recipes. Duplicate resources and malformed JSON are reported with source locators.

## Datapack host discovery

The separate `packages/node-host` package exports `discoverDatapacksInInstance`. It discovers directory and ZIP datapacks under the instance-level `datapacks/` folder, `world/datapacks/`, and each `saves/<world>/datapacks/` folder. Additional roots can be supplied explicitly. It reads JSON resources below each pack's `data/` directory, with per-file size and per-pack file-count limits; ZIP entries are not extracted to disk.
