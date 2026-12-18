# Domain packages

This repository is being extended from exported modpack datasets into a reusable, modpack-agnostic quest-intelligence system. The current tracked root contains the exported `items.json`, `recipes.json`, `tags.json`, and `icon-index.json` datasets plus these domain packages. There is currently no root application source, package manifest, TypeScript configuration, or extraction-script directory in this branch.

## Boundaries

- `extraction-engine` coordinates source-specific adapters and emits canonical knowledge data. It does not own filesystem discovery or modpack-specific parsing.
- `knowledge-graph` owns normalized modpack entities, recipes, provenance, and validation.
- `quest-engine` owns canonical quest contracts and quest intelligence. It must not depend on FTB Quests, Better Questing, or any other consumer.
- `quest-export` will own JSON serialization, REST exposure, and downstream adapters.
- Extraction adapters read supported modpack sources and emit the canonical knowledge contracts.

## Current status

The knowledge-graph package includes canonical item/recipe contracts, a structural normalizer for the existing JSON export shapes, validation, and a public entry point. The extraction-engine package includes adapter registration, source resolution, a multi-source pipeline, conflict diagnostics, and a concrete `PlannerJsonAdapter` for `items.json`, `recipes.json`, and `tags.json`. The quest-engine package currently defines canonical quest contracts and a public entry point.

The host must inject file-reading behavior and explicit modpack/loader metadata. This prevents the domain packages from depending on a particular runtime or guessing pack identity from item namespaces. The adapter parses the existing exported dataset format; it does not yet discover or read raw Minecraft mod JARs, manifests, datapacks, or KubeJS directories.

## Integration and verification status

These packages are domain modules, not yet configured as separately published npm workspaces. A root TypeScript configuration and npm scripts now type-check the package sources, and GitHub Actions runs the type-check plus adapter regression tests on pushes and pull requests. The first fixture tests cover duplicate-output recipe preservation, tag-member placeholders, explicit modpack identity, and extraction-pipeline integration. The static export files are preserved unchanged.

The repository still has no application source or raw modpack extraction scripts. The CI workflow has completed successfully on the current package implementation: TypeScript type-checking and all adapter regression tests passed.

## Next migration steps

1. Add a host/CLI package with injected filesystem and archive readers.
2. Add pack manifest and loader metadata discovery; require explicit metadata when discovery is unavailable.
3. Add raw-source adapters for mod JAR metadata, datapacks, and KubeJS.
4. Wire package build configuration and automated fixtures against the checked-in JSON exports.
5. Build the knowledge graph and progression inference on top of validated canonical data.

Do not remove or rewrite any downstream planner/resolver behavior until that application code is present in this repository and covered by regression tests.
