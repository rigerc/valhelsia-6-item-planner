# Domain packages

This repository is being extended from exported modpack datasets into a reusable, modpack-agnostic quest-intelligence system. The checked-in datasets remain the initial regression fixture; domain and host packages provide the extraction foundation.

## Boundaries

- `extraction-engine` coordinates source-specific adapters and emits canonical knowledge data. It does not own filesystem discovery.
- `knowledge-graph` owns normalized modpack entities, recipes, provenance, validation, and inferred progression graphs.
- `quest-engine` owns canonical quest contracts and quest intelligence. It must not depend on FTB Quests, Better Questing, or any other consumer.
- `node-host` owns Node filesystem and ZIP/JAR access for inspecting local Minecraft instances.
- `quest-export` is a planned package for JSON serialization, REST exposure, and downstream adapters.

## Current extraction capabilities

The extraction engine includes:

- A planner JSON adapter for the existing `items.json`, `recipes.json`, and `tags.json` exports.
- CurseForge and Modrinth pack-manifest metadata discovery.
- Loader-neutral normalization of Forge, NeoForge, Fabric, and Quilt mod JAR metadata.
- Canonical item/recipe normalization, evidence, validation, and multi-source extraction orchestration.

The Node host provides `discoverModpackInstance(instanceDirectory)` for manifests and installed JAR metadata, plus `discoverDatapacksInInstance(instanceDirectory)` for directory and ZIP datapacks. Datapack discovery scans instance-level and world-level datapack roots, extracts recipes, item/block tags, loot tables, and advancements, and applies per-file and per-pack limits. Archive entries are read without extracting files to disk.

The extraction engine remains runtime-neutral. ZIP/filesystem I/O is isolated in `node-host`; parsing and canonical contracts remain in domain packages. Datapack loot tables and advancements retain their structured JSON definitions until their semantics can be normalized without losing serializer-specific information. When no supported pack manifest exists, the host returns installed mod metadata separately and does not fabricate a modpack identity.

## Progression inference

`inferProgression(dataset)` in `knowledge-graph` derives a portable graph from canonical recipe inputs and outputs:

- Item nodes include inferred zero-based stages, producer recipe IDs, and whether no crafting producer was found.
- Recipe transitions retain all required inputs, explicit alternatives, output quantities, source evidence, and a confidence score.
- Multiple recipes that produce an item are treated as alternative production paths; ingredients within one recipe remain conjunctive requirements.
- Strongly connected recipe dependencies are marked with an unknown stage and warning diagnostics instead of receiving misleading stage numbers.
- Missing item definitions are retained as dependency nodes and reported, not silently discarded.

The inference is intentionally conservative: "no recipe producer" means externally obtainable relative to the extracted recipe set, not proof of a world-generation or loot source. The output is a versioned data contract and does not know which quest system, if any, consumes it.

## Verification

The root npm configuration and TypeScript configuration type-check all package sources. GitHub Actions runs TypeScript checks and extraction regression tests on pushes and pull requests. Tests cover legacy dataset extraction, loader metadata formats, manifest discovery, datapack recipes/tags/loot tables/advancements, temporary on-disk instances, and progression graph inference.

The repository still has no application source or raw quest-system extraction adapters. Static export files remain unchanged. The quest engine now derives quest opportunities from the portable progression graph and validates canonical candidates against the source item and recipe catalogues.

Do not remove or rewrite downstream planner/resolver behavior until the corresponding application source is present in this repository and covered by regression tests.

KubeJS is intentionally out of scope; no KubeJS script execution or KubeJS-specific extraction is part of this architecture.


## Quest opportunity discovery

`discoverQuestOpportunities(dataset, progression?)` in `quest-engine` emits one canonical quest candidate per supported craftable output. It preserves multiple producing recipes as alternative completion paths, derives stable quest IDs, progression stages, difficulty, common prerequisites, compatibility metadata, evidence, and confidence. Unknown-stage outputs and outputs without validated item or recipe definitions are reported as diagnostics rather than silently promoted to quests.

`validateCanonicalQuests(document, dataset)` checks objective targets, recipe references, prerequisite references, confidence values, and modpack/Minecraft-version compatibility. The generated candidates remain `suggested`; this package does not publish to or depend on any quest mod. Quest-mod integrations belong in future export adapters.


## Portable JSON quest export

The `quest-export` package provides a modpack- and quest-system-neutral JSON boundary:

- `exportQuestJson(document, { indent? })` serializes a canonical quest document using schema version `1.0`. Indentation defaults to two spaces; set it to zero for compact output.
- `importQuestJson(json)` parses and checks the canonical document shape and schema version.
- `assertCanonicalDocument(value)` exposes the same lightweight structural boundary check.

Example:

```ts
import { exportQuestJson } from "../quest-export";

const json = exportQuestJson({
  schemaVersion: "1.0",
  quests: opportunities.quests,
});
```

The JSON exporter deliberately preserves canonical data, including alternative completion paths, evidence, confidence, compatibility, prerequisites, and rewards. It does not silently rewrite identifiers or translate to a quest-mod format. Structural checks are not a substitute for pack-aware validation; call `validateCanonicalQuests(document, dataset)` before exporting when the source dataset is available. Consumer-specific formats belong in future adapters.
