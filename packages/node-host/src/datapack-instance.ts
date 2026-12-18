import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import * as yauzl from "yauzl";
import type { ExtractionDiagnostic } from "../../extraction-engine/src/schema";
import { extractDatapackFiles, type DatapackExtractionResult, type DatapackFileInput } from "../../extraction-engine/src/datapack-json-adapter";

export interface DatapackDiscoveryOptions {
  /** Additional datapack roots, relative to the instance or absolute. */
  additionalDatapackDirectories?: string[];
  /** Maximum number of JSON files read from one datapack. Default: 10000. */
  maxFilesPerPack?: number;
  /** Maximum uncompressed size per JSON file. Default: 4 MiB. */
  maxJsonBytes?: number;
}
export interface DatapackInstanceDiscoveryResult extends DatapackExtractionResult {
  datapackPacks: string[];
  diagnostics: ExtractionDiagnostic[];
}
const DEFAULT_MAX_FILES = 10000;
const DEFAULT_MAX_JSON_BYTES = 4 * 1024 * 1024;

async function existsDirectory(directory: string): Promise<boolean> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries.length >= 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
async function discoverPackLocations(root: string, additional: string[]): Promise<string[]> {
  const roots = [
    path.join(root, "datapacks"),
    path.join(root, "world", "datapacks"),
    ...additional.map((entry) => path.resolve(root, entry)),
  ];
  const saves = path.join(root, "saves");
  try {
    const worlds = await readdir(saves, { withFileTypes: true });
    for (const world of worlds) if (world.isDirectory()) roots.push(path.join(saves, world.name, "datapacks"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const locations: string[] = [];
  for (const packRoot of [...new Set(roots)]) {
    if (!(await existsDirectory(packRoot))) continue;
    const entries = await readdir(packRoot, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(packRoot, entry.name);
      if (entry.isDirectory()) locations.push(absolute);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".zip")) locations.push(absolute);
    }
  }
  return [...new Set(locations)].sort((a, b) => a.localeCompare(b));
}
async function readDirectoryPack(packPath: string, maxFiles: number, maxBytes: number): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const dataRoot = path.join(packPath, "data");
  async function visit(directory: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) {
        if (Object.keys(files).length >= maxFiles) throw new Error("Datapack JSON file count exceeds configured limit (" + maxFiles + ").");
        const stat = await import("node:fs/promises").then((fs) => fs.stat(absolute));
        if (stat.size > maxBytes) throw new Error("Datapack JSON file exceeds configured size limit: " + absolute);
        const relative = path.relative(packPath, absolute).split(path.sep).join("/");
        files[relative] = await readFile(absolute, "utf8");
      }
    }
  }
  await visit(dataRoot);
  return files;
}
function readZipDataFiles(archivePath: string, maxFiles: number, maxBytes: number): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    const files: Record<string, string> = {};
    yauzl.open(archivePath, { lazyEntries: true, autoClose: true, decodeStrings: true }, (openError, zipFile) => {
      if (openError || !zipFile) {
        reject(openError ?? new Error("Unable to open datapack ZIP."));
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
        resolve(files);
      });
      zipFile.on("entry", (entry) => {
        const name = entry.fileName.replace(/\\/g, "/");
        const segments: string[] = name.split("/");
        if (!name.startsWith("data/") || !name.toLowerCase().endsWith(".json") ||
            name.startsWith("/") || segments.some((segment) => segment === "..")) {
          zipFile.readEntry();
          return;
        }
        if (entry.uncompressedSize > maxBytes) {
          fail(new Error("Datapack JSON entry exceeds configured size limit: " + name));
          return;
        }
        if (Object.keys(files).length >= maxFiles) {
          fail(new Error("Datapack JSON file count exceeds configured limit (" + maxFiles + ")."));
          return;
        }
        zipFile.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) {
            fail(streamError ?? new Error("Unable to read datapack ZIP entry: " + name));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              stream.destroy(new Error("Datapack JSON entry exceeds configured size limit: " + name));
              return;
            }
            chunks.push(chunk);
          });
          stream.on("error", fail);
          stream.on("end", () => {
            files[name] = Buffer.concat(chunks).toString("utf8");
            zipFile.readEntry();
          });
        });
      });
      zipFile.readEntry();
    });
  });
}

/** Discovers datapacks in instance-level, world-level, and explicitly configured roots. */
export async function discoverDatapacksInInstance(
  instanceDirectory: string,
  options: DatapackDiscoveryOptions = {},
): Promise<DatapackInstanceDiscoveryResult> {
  const root = path.resolve(instanceDirectory);
  const maxFiles = options.maxFilesPerPack ?? DEFAULT_MAX_FILES;
  const maxBytes = options.maxJsonBytes ?? DEFAULT_MAX_JSON_BYTES;
  const locations = await discoverPackLocations(root, options.additionalDatapackDirectories ?? []);
  const inputs: DatapackFileInput[] = [];
  const diagnostics: ExtractionDiagnostic[] = [];
  for (const location of locations) {
    const packPath = path.relative(root, location).split(path.sep).join("/");
    try {
      const files = location.toLowerCase().endsWith(".zip")
        ? await readZipDataFiles(location, maxFiles, maxBytes)
        : await readDirectoryPack(location, maxFiles, maxBytes);
      inputs.push({ sourceId: "instance-datapacks", packPath, files });
    } catch (error) {
      diagnostics.push({
        code: "datapack-read-failed",
        message: "Unable to inspect datapack " + packPath + ": " + (error as Error).message,
        severity: "warning",
        sourceId: "instance-datapacks",
        locator: packPath,
      });
    }
  }
  if (locations.length === 0) diagnostics.push({
    code: "no-datapacks-found",
    message: "No datapacks were found in the instance datapacks directory or discovered world datapacks directories.",
    severity: "info",
    sourceId: "instance-datapacks",
  });
  const extracted = extractDatapackFiles(inputs);
  return { ...extracted, datapackPacks: inputs.map((input) => input.packPath), diagnostics: [...diagnostics, ...extracted.diagnostics] };
}
