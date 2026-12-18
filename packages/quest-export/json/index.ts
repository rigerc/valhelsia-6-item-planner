import { QUEST_SCHEMA_VERSION } from "../../quest-engine/src/schema";
import type { CanonicalQuestDocument } from "../../quest-engine/src/schema";

/** Options for portable canonical JSON serialization. */
export interface JsonExportOptions {
  /** Indentation spaces. Use 0 for compact JSON. Defaults to 2. */
  indent?: number;
}

/**
 * Serialize a canonical quest document as UTF-8-ready JSON text.
 * The canonical document is emitted unchanged: no quest-mod-specific fields
 * or lossy transformations are introduced by this exporter.
 */
export function exportQuestJson(
  document: CanonicalQuestDocument,
  options: JsonExportOptions = {},
): string {
  assertCanonicalDocument(document);
  const indent = options.indent ?? 2;
  if (!Number.isInteger(indent) || indent < 0 || indent > 10) {
    throw new RangeError("JSON export indentation must be an integer between 0 and 10.");
  }
  return JSON.stringify(document, null, indent);
}

/** Parse JSON text into the canonical quest document contract. */
export function importQuestJson(json: string): CanonicalQuestDocument {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    throw new SyntaxError(`Invalid quest JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  assertCanonicalDocument(value);
  return value;
}

/** Lightweight boundary check; use validateCanonicalQuests for pack-aware validation. */
export function assertCanonicalDocument(value: unknown): asserts value is CanonicalQuestDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Quest JSON must be an object.");
  }
  const document = value as Record<string, unknown>;
  if (document.schemaVersion !== QUEST_SCHEMA_VERSION) {
    throw new TypeError(`Unsupported quest schema version: ${String(document.schemaVersion)}`);
  }
  if (!Array.isArray(document.quests)) {
    throw new TypeError("Quest JSON must contain a quests array.");
  }
  for (const [index, candidate] of document.quests.entries()) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new TypeError(`quests[${index}] must be an object.`);
    }
    const quest = candidate as Record<string, unknown>;
    if (typeof quest.id !== "string" || quest.id.length === 0
      || typeof quest.title !== "string" || !Array.isArray(quest.objectives)
      || !Array.isArray(quest.prerequisites) || !Array.isArray(quest.rewards)
      || !quest.compatibility || typeof quest.compatibility !== "object"
      || !quest.metadata || typeof quest.metadata !== "object") {
      throw new TypeError(`quests[${index}] does not satisfy the canonical quest shape.`);
    }
  }
}
