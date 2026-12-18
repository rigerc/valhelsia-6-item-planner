import type { ExtractionAdapter, ExtractionSource } from "./schema";

export class ExtractionAdapterRegistry {
  private readonly adapters = new Map<string, ExtractionAdapter>();

  register(adapter: ExtractionAdapter): void {
    if (this.adapters.has(adapter.id)) {
      throw new Error(`An extraction adapter named "${adapter.id}" is already registered.`);
    }
    this.adapters.set(adapter.id, adapter);
  }

  resolve(source: ExtractionSource): ExtractionAdapter {
    const matches = [...this.adapters.values()].filter((adapter) => adapter.supports(source));
    if (matches.length === 0) {
      throw new Error(`No extraction adapter supports source "${source.id}" (${source.kind}).`);
    }
    if (matches.length > 1) {
      throw new Error(`Source "${source.id}" is ambiguous: ${matches.map((adapter) => adapter.id).join(", ")}.`);
    }
    return matches[0];
  }

  list(): ReadonlyArray<Pick<ExtractionAdapter, "id" | "version">> {
    return [...this.adapters.values()].map(({ id, version }) => ({ id, version }));
  }
}
