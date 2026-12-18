import type { ModpackIdentity, SourceEvidence } from "../../knowledge-graph/src/schema";
import type { ExtractionDiagnostic } from "./schema";

export type ModMetadataFormat = "forge-mods-toml" | "neoforge-mods-toml" | "fabric-mod-json" | "quilt-mod-json";
export interface ModJarMetadataInput {
  sourceId: string;
  archivePath: string;
  entries: Partial<Record<"META-INF/mods.toml" | "META-INF/neoforge.mods.toml" | "fabric.mod.json" | "quilt.mod.json", string>>;
}
export interface InstalledModDependency { modId: string; versionRange?: string; mandatory?: boolean; }
export interface InstalledModMetadata {
  id: string; version?: string; name?: string; format: ModMetadataFormat;
  archivePath: string; dependencies: InstalledModDependency[];
}
export interface InstalledModDiscoveryResult {
  mods: ModpackIdentity["mods"];
  metadata: InstalledModMetadata[];
  evidence: SourceEvidence[];
  diagnostics: ExtractionDiagnostic[];
}
type JsonRecord = Record<string, unknown>;
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseJson(text: string): JsonRecord | undefined {
  try { const value: unknown = JSON.parse(text); return isRecord(value) ? value : undefined; } catch { return undefined; }
}
function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
function parseTomlScalar(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { const parsed: unknown = JSON.parse(trimmed); return typeof parsed === "string" ? parsed : undefined; }
    catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1);
  return trimmed && !trimmed.startsWith("#") ? trimmed.split(/\s+#/, 1)[0].trim() : undefined;
}
interface TomlSection { name: string; values: Record<string, string>; }
function parseTomlSections(text: string): TomlSection[] {
  const sections: TomlSection[] = [];
  let current: TomlSection = { name: "", values: {} };
  sections.push(current);
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const section = line.match(/^\[\[?([^\]]+)\]\]?$/);
    if (section) { current = { name: section[1].trim(), values: {} }; sections.push(current); continue; }
    const assignment = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.*?)\s*$/);
    if (assignment) {
      const value = parseTomlScalar(assignment[2]);
      if (value !== undefined) current.values[assignment[1]] = value;
    }
  }
  return sections;
}
function parseForgeMetadata(input: ModJarMetadataInput, text: string, format: "forge-mods-toml" | "neoforge-mods-toml"): InstalledModMetadata[] {
  const sections = parseTomlSections(text);
  const mods: InstalledModMetadata[] = [];
  for (const section of sections.filter((entry) => entry.name === "mods")) {
    const id = section.values.modId;
    if (!id) continue;
    const dependencies: InstalledModDependency[] = [];
    for (const dependencySection of sections) {
      if (!dependencySection.name.startsWith(\`dependencies.\${id}\`)) continue;
      const dependencyId = dependencySection.name.slice(\`dependencies.\${id}\`.length).replace(/^\./, "");
      if (!dependencyId) continue;
      dependencies.push({
        modId: dependencyId,
        ...(dependencySection.values.versionRange ? { versionRange: dependencySection.values.versionRange } : {}),
        ...(dependencySection.values.mandatory ? { mandatory: dependencySection.values.mandatory.toLowerCase() === "true" } : {}),
      });
    }
    mods.push({
      id, ...(section.values.version ? { version: section.values.version } : {}),
      ...(section.values.displayName ? { name: section.values.displayName } : {}),
      format, archivePath: input.archivePath, dependencies,
    });
  }
  return mods;
}
function parseFabricMetadata(input: ModJarMetadataInput, data: JsonRecord): InstalledModMetadata[] {
  const id = nonEmptyString(data.id);
  if (!id) return [];
  const dependencies: InstalledModDependency[] = [];
  for (const [field, mandatory] of [["depends", true], ["recommends", false]] as const) {
    if (!isRecord(data[field])) continue;
    for (const [modId, range] of Object.entries(data[field] as JsonRecord)) {
      if (typeof range === "string") dependencies.push({ modId, versionRange: range, mandatory });
      else if (Array.isArray(range)) dependencies.push({ modId, versionRange: range.filter((part): part is string => typeof part === "string").join(" || "), mandatory });
    }
  }
  return [{
    id, ...(nonEmptyString(data.version) ? { version: nonEmptyString(data.version) } : {}),
    ...(nonEmptyString(data.name) ? { name: nonEmptyString(data.name) } : {}),
    format: "fabric-mod-json", archivePath: input.archivePath, dependencies,
  }];
}
function parseQuiltMetadata(input: ModJarMetadataInput, data: JsonRecord): InstalledModMetadata[] {
  if (!isRecord(data.quilt_loader)) return [];
  const loader = data.quilt_loader;
  const id = nonEmptyString(loader.id);
  if (!id) return [];
  const metadata = isRecord(loader.metadata) ? loader.metadata : {};
  const dependencies: InstalledModDependency[] = [];
  if (Array.isArray(loader.depends)) for (const dependency of loader.depends) {
    if (!isRecord(dependency) || typeof dependency.id !== "string") continue;
    dependencies.push({
      modId: dependency.id,
      ...(typeof dependency.versions === "string" ? { versionRange: dependency.versions } : {}),
      mandatory: dependency.optional !== true,
    });
  }
  return [{
    id, ...(nonEmptyString(loader.version) ? { version: nonEmptyString(loader.version) } : {}),
    ...(nonEmptyString(metadata.name) ? { name: nonEmptyString(metadata.name) } : {}),
    format: "quilt-mod-json", archivePath: input.archivePath, dependencies,
  }];
}
/** Normalizes loader-specific metadata already read from JAR entries by the host. */
export function discoverInstalledMods(jars: ModJarMetadataInput[]): InstalledModDiscoveryResult {
  const byId = new Map<string, InstalledModMetadata>();
  const evidence: SourceEvidence[] = [];
  const diagnostics: ExtractionDiagnostic[] = [];
  const candidates: Array<{ path: keyof ModJarMetadataInput["entries"]; format: ModMetadataFormat }> = [
    { path: "META-INF/neoforge.mods.toml", format: "neoforge-mods-toml" },
    { path: "META-INF/mods.toml", format: "forge-mods-toml" },
    { path: "fabric.mod.json", format: "fabric-mod-json" },
    { path: "quilt.mod.json", format: "quilt-mod-json" },
  ];
  for (const jar of jars) {
    const found = candidates.filter((candidate) => typeof jar.entries[candidate.path] === "string");
    if (found.length === 0) {
      diagnostics.push({ code: "missing-mod-metadata", message: \`No supported mod metadata entry found in "\${jar.archivePath}".\`, severity: "warning", sourceId: jar.sourceId, locator: jar.archivePath });
      continue;
    }
    if (found.length > 1) diagnostics.push({
      code: "multiple-mod-metadata-formats",
      message: \`Multiple loader metadata entries found in "\${jar.archivePath}"; the most specific recognized entry is used.\`,
      severity: "info", sourceId: jar.sourceId, locator: jar.archivePath,
    });
    const selected = found[0];
    const raw = jar.entries[selected.path] as string;
    let parsed: InstalledModMetadata[] = [];
    if (selected.format === "forge-mods-toml" || selected.format === "neoforge-mods-toml") parsed = parseForgeMetadata(jar, raw, selected.format);
    else {
      const data = parseJson(raw);
      if (!data) {
        diagnostics.push({ code: "invalid-mod-metadata", message: \`Unable to parse \${selected.path} in "\${jar.archivePath}".\`, severity: "warning", sourceId: jar.sourceId, locator: \`\${jar.archivePath}!\${selected.path}\` });
        continue;
      }
      parsed = selected.format === "fabric-mod-json" ? parseFabricMetadata(jar, data) : parseQuiltMetadata(jar, data);
    }
    if (parsed.length === 0) {
      diagnostics.push({ code: "unrecognized-mod-metadata", message: \`Metadata entry \${selected.path} in "\${jar.archivePath}" did not contain a recognized mod identity.\`, severity: "warning", sourceId: jar.sourceId, locator: \`\${jar.archivePath}!\${selected.path}\` });
      continue;
    }
    for (const mod of parsed) {
      evidence.push({ source: jar.sourceId, locator: \`\${jar.archivePath}!\${selected.path}\`, confidence: 1 });
      const existing = byId.get(mod.id);
      if (existing) {
        diagnostics.push({
          code: existing.version === mod.version ? "duplicate-mod-id" : "conflicting-mod-id",
          message: existing.version === mod.version
            ? \`Mod "\${mod.id}" is declared by more than one archive.\`
            : \`Mod "\${mod.id}" has conflicting versions "\${existing.version ?? "unknown"}" and "\${mod.version ?? "unknown"}". The first definition is retained.\`,
          severity: "warning", sourceId: jar.sourceId, locator: jar.archivePath,
        });
        continue;
      }
      byId.set(mod.id, mod);
    }
  }
  const metadata = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { mods: metadata.map(({ id, version }) => ({ id, ...(version ? { version } : {}) })), metadata, evidence, diagnostics };
}
