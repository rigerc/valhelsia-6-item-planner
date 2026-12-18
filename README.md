# Valhelsia 6 Item & Quest Planner

A data-driven planner for Valhelsia 6, combining item discovery, recipe inspection, inferred progression, quest opportunities, and crafting dependency planning.

## Run locally

```bash
npm install
npm run dev
```

Open the local Vite URL printed in the terminal. The frontend reads the checked-in `items.json`, `recipes.json`, `tags.json`, and `icon-index.json` datasets from the repository root.

## Verify and build

```bash
npm run typecheck
npm run build
npm test
```

## Frontend workspace

The React + Vite application includes:

- **Overview:** dataset coverage, inferred progression stages, and navigation shortcuts.
- **Quest board:** generated quest opportunities, alternative completion paths, completion tracking, and canonical JSON import/export.
- **Item catalogue:** searchable item, tag, and unresolved-reference records with mod filtering and recipe connections.
- **Recipe book:** recipe inputs, outputs, machines, and source evidence.
- **Crafting planner:** recursive dependency breakdown for a selected target and quantity.

Quest completion state is stored in browser local storage. Imported quest documents replace generated opportunities for the current browser session. The crafting planner selects a preferred recipe path and currently treats tag ingredients as unresolved ingredient groups rather than expanding tag members into all possible alternatives.

## Local modpack folder import

Use the folder icon in the planner header to select an extracted Minecraft directory. The browser asks for explicit folder access; no local files are uploaded to a server by this feature.

The importer recognizes:
- Installed-instance layouts with a `mods/` directory and optional CurseForge or Modrinth metadata.
- Modpack source layouts containing `manifest.json` or `modrinth.index.json`.
- Planner data exports containing `items.json`, `recipes.json`, and `tags.json`; when all three are present, they replace the active catalogue and progression graph.

The importer reports detected JAR and datapack JSON file counts. It does not yet inspect JAR internals or merge datapack recipe/tag definitions. If a folder has no complete planner JSON export, the current catalogue remains loaded while detected pack identity is applied. This avoids presenting unparsed mod contents as extracted item/recipe data.

## Domain packages

The canonical extraction, knowledge graph, quest opportunity, and quest JSON export packages live under `packages/`. Their contracts remain independent of the React presentation layer. See [packages/README.md](packages/README.md) for package boundaries and domain behavior.

## Absolute-path import and JAR inspection

Run the planner on the same machine that stores the Minecraft instance:

```bash
npm install
npm run dev
```

The **Local instance path** field accepts an absolute path to an installed instance or extracted modpack directory. The Vite Node host calls the existing `discoverModpackInstance()` and `discoverDatapacksInInstance()` services to inspect the folder directly.

JAR inspection reads only recognized metadata entries from each archive (Forge/NeoForge `mods.toml`, Fabric `fabric.mod.json`, and Quilt `quilt.mod.json`). It reports mod IDs, names, versions, loader metadata format, dependency declarations, and per-archive diagnostics without extracting JAR files to disk. Datapack discovery includes instance/world datapack directories and supported datapack ZIPs.

This endpoint is intended for a local development/preview host. It binds Vite to loopback (`127.0.0.1`) rather than exposing filesystem access to the network. The browser UI cannot access arbitrary local paths directly; path inspection is performed by the Node process running the planner. For a remote deployment, do not expose this endpoint without adding authentication, authorization, and path allowlisting.
