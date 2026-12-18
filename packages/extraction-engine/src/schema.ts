import type { KnowledgeItem, KnowledgeRecipe, ModpackIdentity, SourceEvidence } from "../../knowledge-graph/src/schema";

export const EXTRACTION_ENGINE_VERSION = "1.0" as const;

export interface ExtractionSource {
  id: string;
  kind: "directory" | "archive" | "manifest" | "remote" | "unknown";
  location: string;
  format?: string;
}

export interface ExtractionContext {
  sources: ExtractionSource[];
  options: Record<string, string | number | boolean>;
  /** Must be supplied by the caller; extraction never guesses pack or loader identity. */
  modpackIdentity?: ModpackIdentity;
  /** Host-provided I/O keeps the engine independent of Node, browser, and archive APIs. */
  readText?: (source: ExtractionSource, relativePath: string) => Promise<string>;
}

export interface ExtractionDiagnostic {
  code: string;
  message: string;
  severity: "error" | "warning" | "info";
  sourceId?: string;
  locator?: string;
}

export interface ExtractionResult {
  modpack: ModpackIdentity;
  items: KnowledgeItem[];
  recipes: KnowledgeRecipe[];
  evidence: SourceEvidence[];
  diagnostics: ExtractionDiagnostic[];
}

export interface ExtractionAdapter {
  id: string;
  version: string;
  supports(source: ExtractionSource): boolean;
  extract(source: ExtractionSource, context: ExtractionContext): Promise<ExtractionResult>;
}

export interface ExtractionRun {
  engineVersion: typeof EXTRACTION_ENGINE_VERSION;
  startedAt: string;
  completedAt: string;
  result: ExtractionResult;
}
