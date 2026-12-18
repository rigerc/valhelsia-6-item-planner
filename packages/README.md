# Domain packages

This repository is being extended from exported modpack datasets into a reusable, modpack-agnostic quest-intelligence system. The checked-in datasets remain the initial regression fixture; domain and host packages now provide the extraction foundation.

## Boundaries

- `extraction-engine` coordinates source-specific adapters and emits canonical knowledge data. It does not own filesystem discovery.
- `knowledge-graph` owns normalized modpack entities, recipes, provenance, and validation.
- `quest-engine` owns canonical quest contracts and quest intelligence. It must not depend on FTB Quests, Better Questing, or any other consumer.
- `node-host` owns Node filesystem and ZIP/JAR access for inspecting local Minecraft instances.
- `quest-export` is a planned package for JSON serialization, REST exposure, and downstream adapters.

## Current extraction capabilities

The extraction engine includes:

- A planner JSON adapter for the existing `items.json`, `recipes.json`, and `tags.json` exports.
- CurseForge and Modrinth pack-manifest metadata discovery.
- Loader-neutral normalization of Forge, NeoForge, Fabric, and Quilt mod JAR metadata.
- Canonical item/recipe normalization, evidence, validation, and multi-source extraction orchestration.

The Node host provides `discoverModpackInstance(instanceDirectory)`. It reads root pack manifests, recursively enumerates JARs under `mods/`, reads only supported metadata entries from ZIP archives, and joins the discovered installed mod inventory with a recognized pack identity. Archive metadata reads are bounded in size and do not extract files to disk.

The extraction engine remains runtime-neutral. ZIP/filesystem I/O is isolated in `node-host`; parsing and canonical contracts remain in domain packages. When no supported pack manifest exists, the host returns installed mod metadata separately and does not fabricate a modpack identity.

## Verification

The root npm configuration and TypeScript configuration type-check all package sources. GitHub Actions runs TypeScript checks and extraction regression tests on pushes and pull requests. Tests cover legacy dataset extraction, loader metadata formats, manifest discovery, and a temporary on-disk Minecraft instance with a generated JAR fixture.

The repository still has no application source or raw quest-system extraction adapters. Static export files remain unchanged. The next work should build on the host's discovered mod inventory to add datapack extraction and then KubeJS-aware extraction, while keeping dynamic/script-derived definitions confidence-aware.

Do not remove or rewrite downstream planner/resolver behavior until the corresponding application source is present in this repository and covered by regression tests.
