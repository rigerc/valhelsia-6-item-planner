# Universal extraction engine

This package coordinates source-specific extraction adapters and emits the canonical knowledge-graph contracts. It does not contain Minecraft-loader, modpack-brand, or quest-system assumptions.

## Adapter contract

Each adapter declares a stable ID and version, identifies supported source descriptors, and returns normalized items, recipes, modpack identity, provenance, and diagnostics. Adapters should parse one source format or ecosystem boundary; they should not own graph construction or quest inference.

## Pipeline behavior

- Resolves exactly one adapter for each source.
- Rejects mixed modpack identities rather than silently combining unrelated datasets.
- Deduplicates entities by canonical ID.
- Retains the first definition when duplicate IDs conflict and emits a warning.
- Preserves extraction diagnostics and source evidence.

The pipeline deliberately accepts source descriptors and an adapter registry. Filesystem discovery, archive reading, Minecraft loader manifests, and legacy Valhelsia-specific parsing belong in adapters or host applications, not in this orchestration layer.
