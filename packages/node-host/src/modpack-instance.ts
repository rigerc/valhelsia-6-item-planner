import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import * as yauzl from "yauzl";
import type { ModpackIdentity } from "../../knowledge-graph/src/schema";
import { discoverModpackMetadata, type MetadataManifestInput } from "../../extraction-engine/src/metadata-discovery";
import {
  discoverInstalledMods,
  type InstalledModDiscoveryResult,
  type ModJarMetadataInput,
} from "../../extraction-engine/src/mod-jar-metadata";
import type { ExtractionDiagnostic } from "../../extraction-engine/src/schema";

const MOD_METADATA_ENTRIES = [
  "META-INF/neoforge.mods.toml",
  "META-INF/mods.toml",
  "fabric.mod.json",
  "quilt.mod.json",
] as const;
const DEFAULT_MAX_METADATA_BYTES = 1024 * 1024;

export interface ModpackInstanceOptions {
  /** Recursively inspect nested directories under the instance's mods directory. */
  recursive?: boolean;
  /** Maximum uncompressed size accepted for each metadata entry. */
  maxMetadataBytes?: number;
}
export interface ModpackInstanceDiscoveryResult {
  instancePath: string;
  identity?: ModpackIdentity;
  modDiscovery: InstalledModDiscoveryResult;
  diagnostics: ExtractionDiagnostic[];
  manifestEvidence: MetadataManifestInput[];
}

async function listJarFiles(directory: string, recursive: boolean): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const files: string[] = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".jar")) files.push(absolute);
    else if (recursive && entry.isDirectory()) files.push(...await listJarFiles(absolute, recursive));
  }
  return files.sort((a, b) => a.localeCompare(b));
}

function readZipEntries(
  archivePath: string,
  requestedEntries: readonly string[],
  maxBytes: number,
): Promise<Partial<Record<(typeof MOD_METADATA_ENTRIES)[number], string>>> {
  return new Promise((resolve, reject) => {
    const found: Partial<Record<(typeof MOD_METADATA_ENTRIES)[number], string>> = {};
    const requested = new Set<string>(requestedEntries);
    yauzl.open(archivePath, { lazyEntries: true, autoClose: true, decodeStrings: true }, (openError, zipFile) => {
      if (openError || !zipFile) {
        reject(openError ?? new Error("Unable to open archive."));
        return;
      }
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        zipFile.close();
        reject(error);
      };
      zipFile.on("error", fail);
      zipFile.on("end", () => {
        if (settled) return;
        settled = true;
        resolve(found);
      });
      zipFile.on("entry", (entry) => {
        const normalizedName = entry.fileName.replace(/\\/g, "/");
        if (!requested.has(normalizedName) || normalizedName.endsWith("/")) {
          zipFile.readEntry();
          return;
        }
        if (entry.uncompressedSize > maxBytes) {
          fail(new Error("Metadata entry exceeds the configured uncompressed size limit: " + normalizedName));
          return;
        }
        zipFile.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) {
            fail(streamError ?? new Error("Unable to read archive entry: " + normalizedName));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              stream.destroy(new Error("Metadata entry exceeds the configured uncompressed size limit: " + normalizedName));
              return;
            }
            chunks.push(chunk);
          });
          stream.on("error", fail);
          stream.on("end", () => {
            found[normalizedName as (typeof MOD_METADATA_ENTRIES)[number]] = Buffer.concat(chunks).toString("utf8");
            zipFile.readEntry();
          });
        });
      });
      zipFile.readEntry();
    });
  });
}

/**
 * Inspects a conventional Minecraft instance directory. The host owns filesystem
 * and ZIP access; normalized metadata is delegated to the universal extractor.
 */
export async function discoverModpackInstance(
  instanceDirectory: string,
  options: ModpackInstanceOptions = {},
): Promise<ModpackInstanceDiscoveryResult> {
  const instancePath = path.resolve(instanceDirectory);
  const recursive = options.recursive ?? true;
  const maxBytes = options.maxMetadataBytes ?? DEFAULT_MAX_METADATA_BYTES;
  const diagnostics: ExtractionDiagnostic[] = [];
  const manifestEvidence: MetadataManifestInput[] = [];

  for (const manifestPath of ["manifest.json", "modrinth.index.json"]) {
    try {
      const text = await readFile(path.join(instancePath, manifestPath), "utf8");
      manifestEvidence.push({ sourceId: "instance-manifest", path: manifestPath, text });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        diagnostics.push({
          code: "manifest-read-failed",
          message: "Unable to read " + manifestPath + ": " + (error as Error).message,
          severity: "warning",
          sourceId: "instance-manifest",
          locator: manifestPath,
        });
      }
    }
  }

  const metadataDiscovery = discoverModpackMetadata(manifestEvidence);
  diagnostics.push(...metadataDiscovery.diagnostics);

  const modsDirectory = path.join(instancePath, "mods");
  const jarPaths = await listJarFiles(modsDirectory, recursive);
  if (jarPaths.length === 0) {
    diagnostics.push({
      code: "no-mod-jars-found",
      message: "No JAR files were found in the instance mods directory.",
      severity: "warning",
      sourceId: "instance",
      locator: path.relative(instancePath, modsDirectory),
    });
  }

  const inputs: ModJarMetadataInput[] = [];
  for (const archivePath of jarPaths) {
    const relativeArchivePath = path.relative(instancePath, archivePath).split(path.sep).join("/");
    try {
      const entries = await readZipEntries(archivePath, MOD_METADATA_ENTRIES, maxBytes);
      inputs.push({ sourceId: "instance-mods", archivePath: relativeArchivePath, entries });
    } catch (error) {
      diagnostics.push({
        code: "mod-archive-read-failed",
        message: "Unable to inspect " + relativeArchivePath + ": " + (error as Error).message,
        severity: "warning",
        sourceId: "instance-mods",
        locator: relativeArchivePath,
      });
    }
  }

  const modDiscovery = discoverInstalledMods(inputs);
  diagnostics.push(...modDiscovery.diagnostics);
  const identity = metadataDiscovery.identity
    ? { ...metadataDiscovery.identity, mods: modDiscovery.mods }
    : undefined;

  return { instancePath, ...(identity ? { identity } : {}), modDiscovery, diagnostics, manifestEvidence };
}
