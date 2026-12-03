import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import express from "express";
import { CopilotService } from "./copilot";
import { createApp } from "./app";

const port = Number(process.env.PORT ?? 4317);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("PORT must be an integer from 1024 to 65535.");
const service = new CopilotService();
const app = createApp(service);
const root = fileURLToPath(new URL("../", import.meta.url));
let closeVite: (() => Promise<void>) | undefined;
if (process.env.NODE_ENV === "production") {
  app.use(express.static(resolve(root, "dist")));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(resolve(root, "dist/index.html")),
  );
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root,
    server: { middlewareMode: true, hmr: false },
    appType: "spa",
  });
  app.use(vite.middlewares);
  closeVite = () => vite.close();
}
const server = app.listen(port, "127.0.0.1", () => {
  console.log(
    `CoFusion: http://127.0.0.1:${port} (local only; Demo sends nothing to Copilot)`,
  );
});
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close();
  await service.close();
  await closeVite?.();
  server.closeAllConnections();
}
process.once("SIGINT", () => {
  void shutdown();
});
process.once("SIGTERM", () => {
  void shutdown();
});
