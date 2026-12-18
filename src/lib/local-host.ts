export interface LocalHostInspection {
  instancePath: string;
  identity: {
    id: string;
    name: string;
    minecraftVersion: string;
    loader: { id: string; version?: string };
    mods: Array<{ id: string; version?: string }>;
  } | null;
  mods: Array<{
    id: string;
    version?: string;
    name?: string;
    format: string;
    archivePath: string;
    dependencies: Array<{ modId: string; versionRange?: string; mandatory?: boolean }>;
  }>;
  modDiagnostics: Array<{ code: string; message: string; severity: string; locator?: string }>;
  datapacks: {
    packs: string[];
    recipes: number;
    tags: number;
    diagnostics: Array<{ code: string; message: string; severity: string; locator?: string }>;
  };
}

export async function inspectLocalModpackPath(path: string): Promise<LocalHostInspection> {
  const response = await fetch("/api/local-modpack/inspect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path }),
  });
  const result = await response.json() as LocalHostInspection | { error?: string };
  if (!response.ok) throw new Error("error" in result && result.error ? result.error : `Local inspection failed (HTTP ${response.status}).`);
  return result as LocalHostInspection;
}
