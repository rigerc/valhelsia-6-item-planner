import type { KnowledgeDataset, KnowledgeRecipe } from "./schema";

export const PROGRESSION_SCHEMA_VERSION = "1.0" as const;

export interface ProgressionNode {
  itemId: string;
  /** Zero-based inferred stage. Null means the item participates in a cycle. */
  stage: number | null;
  obtainableWithoutCrafting: boolean;
  producerRecipeIds: string[];
}

export interface ProgressionDependency {
  itemId: string;
  quantity: number;
  role: "required" | "alternative";
}

export interface ProgressionTransition {
  recipeId: string;
  outputItemId: string;
  outputQuantity: number;
  dependencies: ProgressionDependency[];
  confidence: number;
  evidenceSources: string[];
}

export interface ProgressionDiagnostic {
  code: "dependency-cycle" | "unresolved-dependency" | "missing-producer";
  severity: "warning" | "info";
  itemIds: string[];
  message: string;
}

export interface ProgressionGraph {
  schemaVersion: typeof PROGRESSION_SCHEMA_VERSION;
  modpackId: string;
  nodes: ProgressionNode[];
  transitions: ProgressionTransition[];
  diagnostics: ProgressionDiagnostic[];
}

/**
 * Infer a conservative item-progression graph from normalized recipe data.
 * Every recipe input is a conjunctive requirement; ingredient alternatives are
 * represented as alternatives within that input rather than separate required inputs.
 * No quest format, game loader, or script runtime is involved.
 */
export function inferProgression(dataset: KnowledgeDataset): ProgressionGraph {
  const itemIds = new Set(dataset.items.map((item) => item.id));
  const recipes = dataset.recipes.filter((recipe) => recipe.inputs.length > 0 && recipe.outputs.length > 0);
  const producers = new Map<string, KnowledgeRecipe[]>();
  for (const recipe of recipes) {
    for (const output of recipe.outputs) {
      if (output.isTag || output.id.startsWith("#")) continue;
      const list = producers.get(output.id) ?? [];
      list.push(recipe);
      producers.set(output.id, list);
    }
  }

  const transitions: ProgressionTransition[] = [];
  for (const recipe of recipes) {
    const evidenceConfidence = recipe.evidence.length
      ? recipe.evidence.reduce((sum, entry) => sum + clamp(entry.confidence), 0) / recipe.evidence.length
      : 0.5;
    const evidenceSources = [...new Set(recipe.evidence.map((entry) => entry.source))];
    for (const output of recipe.outputs) {
      if (output.isTag || output.id.startsWith("#")) continue;
      const dependencies: ProgressionDependency[] = [];
      for (const input of recipe.inputs) {
        const primary = input.id;
        if (!input.isTag && !primary.startsWith("#")) {
          dependencies.push({ itemId: primary, quantity: input.quantity, role: "required" });
        }
        for (const alternative of input.alternatives ?? []) {
          dependencies.push({ itemId: alternative, quantity: input.quantity, role: "alternative" });
        }
      }
      transitions.push({
        recipeId: recipe.id,
        outputItemId: output.id,
        outputQuantity: output.quantity,
        dependencies,
        confidence: evidenceConfidence,
        evidenceSources,
      });
    }
  }

  const allReferenced = new Set<string>(itemIds);
  for (const transition of transitions) {
    allReferenced.add(transition.outputItemId);
    for (const dependency of transition.dependencies) allReferenced.add(dependency.itemId);
  }
  const graph = new Map<string, Set<string>>();
  for (const id of allReferenced) graph.set(id, new Set());
  for (const transition of transitions) {
    for (const dependency of transition.dependencies) {
      if (graph.has(dependency.itemId)) graph.get(dependency.itemId)!.add(transition.outputItemId);
    }
  }

  const cyclic = findCyclicNodes(graph);
  const stages = new Map<string, number | null>();
  const visiting = new Set<string>();
  const stageOf = (id: string): number | null => {
    if (stages.has(id)) return stages.get(id)!;
    if (cyclic.has(id) || visiting.has(id)) return null;
    visiting.add(id);
    const candidates = producers.get(id) ?? [];
    let stage: number | null = 0;
    if (candidates.length > 0) {
      const candidateStages = candidates.map((recipe) => {
        // Each ingredient group is conjunctive with the others, while the
        // primary ingredient and its alternatives are mutually substitutable.
        const groupStages = recipe.inputs.map((input) => {
          const ids = [input.id, ...(input.alternatives ?? [])].filter((value) => !value.startsWith("#"));
          const knownStages = ids.map(stageOf).filter((value): value is number => value !== null);
          return knownStages.length ? Math.min(...knownStages) : null;
        });
        if (groupStages.some((value) => value === null)) return null;
        return groupStages.length ? Math.max(...groupStages as number[]) + 1 : 0;
      }).filter((value): value is number => value !== null);
      stage = candidateStages.length ? Math.min(...candidateStages) : null;
    }
    visiting.delete(id);
    stages.set(id, stage);
    return stage;
  };

  const diagnostics: ProgressionDiagnostic[] = [];
  for (const id of cyclic) {
    diagnostics.push({
      code: "dependency-cycle",
      severity: "warning",
      itemIds: [id],
      message: `Item ${id} is part of a cyclic recipe dependency; its stage is unknown.`,
    });
  }
  for (const transition of transitions) {
    for (const dependency of transition.dependencies) {
      if (!itemIds.has(dependency.itemId) && !dependency.itemId.startsWith("#")) {
        diagnostics.push({
          code: "unresolved-dependency",
          severity: "warning",
          itemIds: [dependency.itemId, transition.outputItemId],
          message: `Recipe ${transition.recipeId} references dependency ${dependency.itemId}, which is absent from the item catalogue.`,
        });
      }
    }
  }

  const nodes: ProgressionNode[] = [...allReferenced].sort().map((itemId) => {
    const itemProducers = producers.get(itemId) ?? [];
    if (!itemProducers.length) {
      diagnostics.push({
        code: "missing-producer",
        severity: "info",
        itemIds: [itemId],
        message: `No crafting recipe produces ${itemId}; it is treated as an externally obtainable starting item.`,
      });
    }
    return {
      itemId,
      stage: stageOf(itemId),
      obtainableWithoutCrafting: itemProducers.length === 0,
      producerRecipeIds: itemProducers.map((recipe) => recipe.id).sort(),
    };
  });

  return {
    schemaVersion: PROGRESSION_SCHEMA_VERSION,
    modpackId: dataset.modpack.id,
    nodes,
    transitions: transitions.sort((a, b) => a.recipeId.localeCompare(b.recipeId) || a.outputItemId.localeCompare(b.outputItemId)),
    diagnostics,
  };
}

function clamp(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

/** Tarjan SCC: mark only nodes in multi-node SCCs or self-loops as cyclic. */
function findCyclicNodes(graph: Map<string, Set<string>>): Set<string> {
  let index = 0;
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cyclic = new Set<string>();

  const visit = (node: string): void => {
    indices.set(node, index);
    low.set(node, index);
    index += 1;
    stack.push(node);
    onStack.add(node);

    for (const next of graph.get(node) ?? []) {
      if (!indices.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node)!, low.get(next)!));
      } else if (onStack.has(next)) {
        low.set(node, Math.min(low.get(node)!, indices.get(next)!));
      }
    }

    if (low.get(node) === indices.get(node)) {
      const component: string[] = [];
      let current: string;
      do {
        current = stack.pop()!;
        onStack.delete(current);
        component.push(current);
      } while (current !== node);
      if (component.length > 1 || (graph.get(node)?.has(node) ?? false)) {
        component.forEach((id) => cyclic.add(id));
      }
    }
  };

  for (const node of graph.keys()) if (!indices.has(node)) visit(node);
  return cyclic;
}
