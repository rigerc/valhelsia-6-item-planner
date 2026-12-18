# Domain packages

The repository is being migrated incrementally from a single Valhelsia 6 planner into reusable domain packages. The existing React planner and its dependency resolver remain in `src/` during this migration.

## Boundaries

- `extraction-engine` coordinates source-specific adapters and emits canonical knowledge data. It does not own filesystem discovery or modpack-specific parsing.
- `knowledge-graph` owns normalized modpack entities, recipes, provenance, and validation.
- `quest-engine` owns canonical quest contracts and quest intelligence. It must not depend on FTB Quests, Better Questing, or any other consumer.
- `quest-export` will own JSON serialization, REST exposure, and downstream adapters.
- Extraction adapters read supported modpack sources and emit the canonical knowledge contracts.

## Current status

The knowledge-graph package includes canonical item/recipe contracts, a structural compatibility normalizer for the legacy planner's extracted shapes, validation, and a public entry point. The extraction-engine package includes adapter registration, source resolution, a multi-source extraction pipeline, conflict diagnostics, and a public entry point. The quest-engine package currently defines canonical quest contracts and a public entry point.

The normalizer intentionally uses structural input types rather than importing application types. This keeps the domain package independent while allowing a thin adapter in the current planner to pass its existing data through. Modpack identity and Minecraft/loader versions must be supplied by extraction metadata; they must not be inferred from item namespaces.

## Migration rule

Keep the planner buildable while moving responsibilities behind package boundaries. Do not remove or rewrite the existing dependency resolver until equivalent behavior is covered by automated regression tests.

## Integration status

These packages are domain modules, not yet configured as separately published npm workspaces. The extraction pipeline is an orchestration contract; the existing Valhelsia-specific file readers have not yet been migrated into an adapter. Build and automated test verification remain outstanding until the repository's root project configuration and CI entry points are wired to include the new package sources.
