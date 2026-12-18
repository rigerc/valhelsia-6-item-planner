# Node host integration

This package is the filesystem and archive boundary for the universal extraction engine. It is intentionally separate from the canonical schemas and parsers.

## Inspecting a Minecraft instance

`discoverModpackInstance(instanceDirectory)`:

1. Reads a root CurseForge `manifest.json` or Modrinth `modrinth.index.json`, when present.
2. Enumerates JAR files under `mods/` (recursive by default).
3. Reads only supported metadata entries from each ZIP/JAR.
4. Delegates normalization to `discoverInstalledMods`.
5. Combines discovered installed mod IDs and versions with a recognized pack identity.
6. Returns provenance and diagnostics for missing manifests, missing JAR metadata, unreadable archives, and duplicate/conflicting mod IDs.

Example:

```ts
import { discoverModpackInstance } from "./src/modpack-instance";

const result = await discoverModpackInstance("/path/to/minecraft/instance");
if (result.identity) {
  console.log(result.identity.name, result.identity.mods.length);
}
console.warn(result.diagnostics);
```

The archive reader uses a bounded metadata-entry size (1 MiB by default) and does not extract JAR contents to disk. Set `recursive: false` to inspect only JARs directly inside `mods/`, or override `maxMetadataBytes` for known environments.

The host does not guess a modpack identity when no supported manifest exists. In that case, installed mod metadata is still returned separately in `modDiscovery`, while `identity` remains undefined.

## Datapack discovery

`discoverDatapacksInInstance(instanceDirectory)` scans instance-level `datapacks/`, `world/datapacks/`, and world-save datapack folders under `saves/*/datapacks/`. It supports both unpacked datapack directories and `.zip` datapacks. The extractor reads JSON files under each pack's `data/` tree and returns normalized recipes, item/block tags, loot-table definitions, advancements, evidence, and diagnostics.

The default limits are 10,000 JSON files per pack and 4 MiB per JSON file. Override them with `maxFilesPerPack` and `maxJsonBytes`. Additional nonstandard datapack roots can be supplied through `additionalDatapackDirectories`.
