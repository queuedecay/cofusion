import express, { type ErrorRequestHandler } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { AppEvent, Connection, PromptInput } from "../shared/contracts";
import { runSchema } from "../shared/contracts";

export interface LiveService {
  connect(): Promise<Connection>;
  run(
    input: PromptInput,
    tier: string,
    emit: (event: AppEvent) => void,
    signal: AbortSignal,
  ): Promise<void>;
}
export function allowedHost(host: string | undefined, port: number): boolean {
  return (
    host === `127.0.0.1:${port}` ||
    host === `localhost:${port}` ||
    host === `[::1]:${port}`
  );
}
export function createApp(service: LiveService) {
  const app = express();
  const token = randomBytes(32).toString("hex");
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const port = req.socket.localPort;
    if (!port || !allowedHost(req.headers.host, port)) {
      res.status(403).json({
        error:
          "Unexpected host. Open the loopback address printed by the server.",
      });
      return;
    }
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`) {
      res.status(403).json({ error: "Cross-origin requests are not allowed." });
      return;
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "no-store");
    if (req.path.startsWith("/api") && req.method !== "GET") {
      const candidate = req.headers["x-cofusion-token"];
      if (
        typeof candidate !== "string" ||
        Buffer.byteLength(candidate) !== Buffer.byteLength(token) ||
        !timingSafeEqual(Buffer.from(candidate), Buffer.from(token))
      ) {
        res.status(403).json({
          error: "Missing session protection token. Reload the page.",
        });
        return;
      }
    }
    next();
  });
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/bootstrap", (_req, res) => res.json({ token }));
  app.post("/api/connect", async (_req, res, next) => {
    try {
      res.json(await service.connect());
    } catch (error) {
      next(error);
    }
  });
  let running = false;
  app.post("/api/run", async (req, res) => {
    const parsed = runSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues.map((issue) => issue.message).join(" "),
      });
      return;
    }
    if (running) {
      res.status(409).json({ error: "A live run is already active." });
      return;
    }
    running = true;
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    res.status(200).setHeader("Content-Type", "application/x-ndjson");
    res.flushHeaders();
    const emit = (event: AppEvent) => {
      if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`);
    };
    try {
      await service.run(
        parsed.data.input,
        parsed.data.tier,
        emit,
        controller.signal,
      );
    } catch (error) {
      console.error(
        "Copilot run failed:",
        error instanceof Error ? error.name : "UnknownError",
      );
      emit({
        type: "error",
        message:
          "The live request failed. Check Copilot authentication, account access, and runtime compatibility. No demo was substituted.",
      });
    } finally {
      running = false;
      emit({ type: "end" });
      res.end();
    }
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Unknown API endpoint." }),
  );
  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    _next,
  ) => {
    const tooLarge =
      error instanceof Error &&
      "type" in error &&
      error.type === "entity.too.large";
    res.status(tooLarge ? 413 : 400).json({
      error: tooLarge
        ? "Request body exceeds 2 MB."
        : "The request could not be processed. Check its format and try again.",
    });
  };
  app.use(errorHandler);
  return app;
}
