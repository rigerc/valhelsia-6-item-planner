# Universal extraction engine

This package coordinates source-specific extraction adapters and emits the canonical knowledge-graph contracts. It does not contain Minecraft-loader, modpack-brand, or quest-system assumptions.

## Adapter contract

Each adapter declares a stable ID and version, identifies supported source descriptors, and returns normalized items, recipes, modpack identity, provenance, and diagnostics. Adapters should parse one source format or ecosystem boundary; they should not own graph construction or quest inference.

The host supplies I/O through `ExtractionContext.readText`. This keeps the package independent of Node.js, browser APIs, archive libraries, and deployment-specific storage. The host must also supply `modpackIdentity`; the engine never guesses Minecraft, loader, or mod versions from resource namespaces.

## Existing planner JSON adapter

`PlannerJsonAdapter` reads three files from a directory-like source:

- `items.json`: array of `{ id, name, mod }` records (optional `tags` are retained).
- `recipes.json`: array of recipes with `id`, `type`, `inputs`, and `outputs`; optional `machine`, ingredient alternatives, and counts are preserved.
- `tags.json`: object mapping tag IDs (for example `#forge:ingots/iron`) to arrays of item IDs.

The adapter expands tag membership onto item records, normalizes recipe ingredients, records source-file provenance, and reports malformed records or missing tag members as diagnostics. It skips malformed individual rows rather than discarding an otherwise readable dataset; invalid JSON or an invalid top-level shape fails the extraction.

A host integration registers the adapter and provides a reader:

```ts
const registry = new ExtractionAdapterRegistry();
registry.register(new PlannerJsonAdapter());

const run = await runExtraction(registry, {
  sources: [{
    id: "pack-export",
    kind: "directory",
    location: "/data/valhelsia-export",
    format: "planner-json-v1",
  }],
  options: {},
  modpackIdentity: {
    id: "example-pack",
    name: "Example Pack",
    minecraftVersion: "1.20.1",
    loader: { id: "forge", version: "47.2.0" },
    mods: [],
  },
  readText: async (_source, relativePath) => hostFileReader(relativePath),
});
```

The example's identity and reader are host-supplied placeholders, not metadata inferred by the adapter.

## Pipeline behavior

- Resolves exactly one adapter for each source.
- Rejects mixed modpack identities rather than silently combining unrelated datasets.
- Deduplicates entities by canonical ID.
- Retains the first definition when duplicate IDs conflict and emits a warning.
- Preserves extraction diagnostics and source evidence.

Filesystem discovery, archive reading, Minecraft loader manifests, and legacy application integration belong in adapters or host applications, not in this orchestration layer.
