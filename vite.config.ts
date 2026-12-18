import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { discoverDatapacksInInstance, discoverModpackInstance } from "./packages/node-host/src/index";

function localModpackHost(): Plugin {
  const handler = async (request: import("node:http").IncomingMessage, response: import("node:http").ServerResponse) => {
    if (request.method !== "POST" || request.url !== "/api/local-modpack/inspect") return false;
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 16 * 1024) {
        response.writeHead(413, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "Request body exceeds 16 KB." }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", async () => {
      try {
        const payload: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!payload || typeof payload !== "object" || typeof (payload as { path?: unknown }).path !== "string" || !(payload as { path: string }).path.trim()) {
          response.writeHead(400, { "content-type": "application/json" });
          response.end(JSON.stringify({ error: "Provide an absolute Minecraft instance or modpack folder path." }));
          return;
        }
        const requestedPath = (payload as { path: string }).path.trim();
        if (!resolve(requestedPath).startsWith("/") && !/^[A-Za-z]:[\\/]/.test(requestedPath)) {
          response.writeHead(400, { "content-type": "application/json" });
          response.end(JSON.stringify({ error: "Enter an absolute filesystem path." }));
          return;
        }
        const [instance, datapacks] = await Promise.all([
          discoverModpackInstance(requestedPath),
          discoverDatapacksInInstance(requestedPath),
        ]);
        response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        response.end(JSON.stringify({
          instancePath: instance.instancePath,
          identity: instance.identity ?? null,
          mods: instance.modDiscovery.metadata,
          modDiagnostics: instance.diagnostics,
          datapacks: { packs: datapacks.datapackPacks, recipes: datapacks.recipes.length, tags: datapacks.tags.length, diagnostics: datapacks.diagnostics },
        }));
      } catch (error) {
        response.writeHead(422, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
      }
    });
    return true;
  };
  return {
    name: "local-modpack-host",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url !== "/api/local-modpack/inspect") return next();
        void handler(request, response).then((handled) => { if (!handled && !response.headersSent) next(); });
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url !== "/api/local-modpack/inspect") return next();
        void handler(request, response).then((handled) => { if (!handled && !response.headersSent) next(); });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localModpackHost()],
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
});
