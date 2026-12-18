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

## Domain packages

The canonical extraction, knowledge graph, quest opportunity, and quest JSON export packages live under `packages/`. Their contracts remain independent of the React presentation layer. See [packages/README.md](packages/README.md) for package boundaries and domain behavior.
