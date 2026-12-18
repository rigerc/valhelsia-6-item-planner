import type { ModpackIdentity, SourceEvidence } from "../../knowledge-graph/src/schema";
import type { ExtractionDiagnostic } from "./schema";

export interface MetadataManifestInput {
  sourceId: string;
  path: string;
  text: string;
}

export interface MetadataDiscoveryResult {
  identity?: ModpackIdentity;
  evidence: SourceEvidence[];
  diagnostics: ExtractionDiagnostic[];
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRecord(input: MetadataManifestInput): JsonRecord | undefined {
  try {
    const value: unknown = JSON.parse(input.text);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function slug(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown-pack";
}

function evidence(input: MetadataManifestInput): SourceEvidence {
  return { source: input.sourceId, locator: input.path, confidence: 1 };
}

function discoverCurseForge(input: MetadataManifestInput, data: JsonRecord): MetadataDiscoveryResult | undefined {
  if (!Array.isArray(data.files) || !isRecord(data.minecraft)) return undefined;
  const minecraftVersion = data.minecraft.version;
  const loaders = Array.isArray(data.minecraft.modLoaders) ? data.minecraft.modLoaders : [];
  const loaderEntry = loaders.find((entry) => isRecord(entry) && typeof entry.id === "string" && entry.primary !== false);
  if (typeof minecraftVersion !== "string" || !isRecord(loaderEntry) || typeof loaderEntry.id !== "string") {
    return {
      evidence: [evidence(input)],
      diagnostics: [{
        code: "incomplete-curseforge-manifest",
        message: "CurseForge manifest is recognized but lacks a Minecraft version or primary loader identifier.",
        severity: "warning",
        sourceId: input.sourceId,
        locator: input.path,
      }],
    };
  }
  const separator = loaderEntry.id.indexOf("-");
  const loaderId = separator < 0 ? loaderEntry.id : loaderEntry.id.slice(0, separator);
  const loaderVersion = separator < 0 ? undefined : loaderEntry.id.slice(separator + 1);
  const name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : "Unnamed CurseForge modpack";
  const version = typeof data.version === "string" ? data.version : "";
  const identity: ModpackIdentity = {
    id: slug(typeof data.name === "string" ? data.name : name),
    name,
    minecraftVersion,
    loader: { id: loaderId.toLowerCase(), ...(loaderVersion ? { version: loaderVersion } : {}) },
    // CurseForge project/file IDs are not mod IDs; do not mislabel them as installed mods.
    mods: [],
  };
  return {
    identity,
    evidence: [evidence(input)],
    diagnostics: version ? [] : [{
      code: "missing-pack-version",
      message: "CurseForge manifest does not declare a modpack version.",
      severity: "info",
      sourceId: input.sourceId,
      locator: input.path,
    }],
  };
}

function discoverModrinth(input: MetadataManifestInput, data: JsonRecord): MetadataDiscoveryResult | undefined {
  if (data.formatVersion !== 1 || !isRecord(data.dependencies)) return undefined;
  const dependencies = data.dependencies;
  const minecraftVersion = dependencies.minecraft;
  if (typeof minecraftVersion !== "string") {
    return {
      evidence: [evidence(input)],
      diagnostics: [{
        code: "incomplete-modrinth-manifest",
        message: "Modrinth index is recognized but does not declare dependencies.minecraft.",
        severity: "warning",
        sourceId: input.sourceId,
        locator: input.path,
      }],
    };
  }
  const loaderKeys = ["forge", "neoforge", "fabric-loader", "quilt-loader"];
  const loaderKey = loaderKeys.find((key) => typeof dependencies[key] === "string");
  if (!loaderKey) {
    return {
      evidence: [evidence(input)],
      diagnostics: [{
        code: "missing-loader-version",
        message: "Modrinth index declares Minecraft but no supported loader version.",
        severity: "warning",
        sourceId: input.sourceId,
        locator: input.path,
      }],
    };
  }
  const loaderId = loaderKey === "fabric-loader" ? "fabric" : loaderKey === "quilt-loader" ? "quilt" : loaderKey;
  const name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : "Unnamed Modrinth modpack";
  const version = typeof data.versionId === "string" ? data.versionId : "";
  return {
    identity: {
      id: slug(typeof data.name === "string" ? data.name : name),
      name,
      minecraftVersion,
      loader: { id: loaderId, version: dependencies[loaderKey] as string },
      // The index lists file paths and hashes, not authoritative mod IDs or versions.
      mods: [],
    },
    evidence: [evidence(input)],
    diagnostics: version ? [] : [{
      code: "missing-pack-version",
      message: "Modrinth index does not declare versionId.",
      severity: "info",
      sourceId: input.sourceId,
      locator: input.path,
    }],
  };
}

/**
 * Discovers pack identity from standard distribution manifests.
 * It intentionally does not infer a mod inventory from opaque project IDs or filenames.
 */
export function discoverModpackMetadata(manifests: MetadataManifestInput[]): MetadataDiscoveryResult {
  const diagnostics: ExtractionDiagnostic[] = [];
  const evidenceRecords: SourceEvidence[] = [];

  for (const input of manifests) {
    const data = parseRecord(input);
    if (!data) {
      diagnostics.push({
        code: "invalid-metadata-manifest",
        message: `Unable to parse metadata manifest at "${input.path}".`,
        severity: "warning",
        sourceId: input.sourceId,
        locator: input.path,
      });
      continue;
    }
    const result = input.path.endsWith("manifest.json")
      ? discoverCurseForge(input, data)
      : input.path.endsWith("modrinth.index.json")
        ? discoverModrinth(input, data)
        : undefined;
    if (!result) continue;
    evidenceRecords.push(...result.evidence);
    diagnostics.push(...result.diagnostics);
    if (result.identity) {
      return { identity: result.identity, evidence: evidenceRecords, diagnostics };
    }
  }

  if (evidenceRecords.length === 0 && diagnostics.length === 0) {
    diagnostics.push({
      code: "no-supported-metadata-manifest",
      message: "No supported CurseForge manifest.json or Modrinth modrinth.index.json was found.",
      severity: "warning",
    });
  }
  return { evidence: evidenceRecords, diagnostics };
}
