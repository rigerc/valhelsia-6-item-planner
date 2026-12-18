# Domain packages

The repository is being migrated incrementally from a single Valhelsia 6 planner into reusable domain packages. The existing React planner and its dependency resolver remain in `src/` during this migration.

## Boundaries

- `knowledge-graph` owns normalized modpack entities, recipes, provenance, and validation.
- `quest-engine` owns canonical quest contracts and quest intelligence. It must not depend on FTB Quests, Better Questing, or any other consumer.
- `quest-export` will own JSON serialization, REST exposure, and downstream adapters.
- Extraction adapters will read supported modpack sources and emit the canonical knowledge contracts.

## Current status

The first contracts and a compatibility normalizer for the planner's existing item/recipe types are in place. The normalizer is an anti-corruption layer, not a replacement for the existing extraction pipeline. Modpack identity and Minecraft/loader versions must be supplied by extraction metadata; they must not be inferred from item namespaces.

## Migration rule

Keep the planner buildable while moving responsibilities behind package boundaries. Do not remove or rewrite the existing dependency resolver until equivalent behavior is covered by automated regression tests.
