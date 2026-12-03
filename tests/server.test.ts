import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer, request, type Server } from "node:http";
import { createApp, type LiveService } from "../server/app";
import { restrictedOptions } from "../server/copilot";
import type { AddressInfo } from "node:net";

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
  servers.length = 0;
});
async function setup(serviceOverrides: Partial<LiveService> = {}) {
  const service: LiveService = {
    connect: vi.fn(async () => ({
      available: true,
      message: "test connection",
      tiers: [{ id: "test", name: "Test", description: "" }],
    })),
    run: vi.fn(async (_input, _tier, emit) => {
      emit({ type: "routing" });
    }),
    ...serviceOverrides,
  };
  const server = createServer(createApp(service));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${address.port}`;
  const response = await fetch(`${base}/api/bootstrap`);
  const { token } = (await response.json()) as { token: string };
  const headers = {
    Origin: base,
    "Content-Type": "application/json",
    "X-CoFusion-Token": token,
  };
  return { base, headers, service };
}
describe("local backend boundary", () => {
  it("requires an expected host, matching origin and a same-origin protection token", async () => {
    const { base, headers } = await setup();
    const invalidHost = await new Promise<number | undefined>((resolve) => {
      request(
        `${base}/api/bootstrap`,
        { headers: { Host: "evil.example" } },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      ).end();
    });
    expect(invalidHost).toBe(403);
    expect(
      (
        await fetch(`${base}/api/connect`, {
          method: "POST",
          headers: { ...headers, Origin: "https://evil.example" },
          body: "{}",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await fetch(`${base}/api/connect`, {
          method: "POST",
          headers: { ...headers, "X-CoFusion-Token": "" },
          body: "{}",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await fetch(`${base}/api/connect`, {
          method: "POST",
          headers,
          body: "{}",
        })
      ).status,
    ).toBe(200);
  });
  it("rejects invalid or augmented run payloads before invoking the SDK", async () => {
    const { base, headers, service } = await setup();
    const response = await fetch(`${base}/api/run`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        input: { prompt: "ok", attachments: [] },
        tier: "test",
        simulatedSkill: "do not send",
      }),
    });
    expect(response.status).toBe(400);
    expect(service.run).not.toHaveBeenCalled();
  });
  it("streams explicit errors without substituting demo results", async () => {
    const { base, headers } = await setup({
      run: async () => {
        throw new Error("upstream failure");
      },
    });
    const response = await fetch(`${base}/api/run`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        input: { prompt: "ok", attachments: [] },
        tier: "test",
      }),
    });
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events.map((event) => event.type)).toEqual(["error", "end"]);
    expect(JSON.stringify(events)).not.toContain("upstream failure");
  });
  it("stops work when the streaming client disconnects and blocks concurrent runs", async () => {
    let cancelled = false;
    const { base, headers } = await setup({
      run: async (_input, _tier, emit, signal) => {
        emit({ type: "routing" });
        await new Promise<void>((resolve) =>
          signal.addEventListener(
            "abort",
            () => {
              cancelled = true;
              resolve();
            },
            { once: true },
          ),
        );
      },
    });
    const controller = new AbortController();
    const request = {
      method: "POST",
      headers,
      body: JSON.stringify({
        input: { prompt: "ok", attachments: [] },
        tier: "test",
      }),
    };
    const response = await fetch(`${base}/api/run`, {
      ...request,
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    expect((await fetch(`${base}/api/run`, request)).status).toBe(409);
    controller.abort();
    await vi.waitFor(() => expect(cancelled).toBe(true));
  });
  it("explicitly disables ambient capabilities and denies permission requests", async () => {
    const options = restrictedOptions("/test-only");
    expect(options.tools?.availableTools).toEqual([]);
    expect(options.enableConfigDiscovery).toBe(false);
    expect(options.skills?.enabled).toBe(false);
    expect(options.hooks).toMatchObject({
      enableHostHooks: false,
      enableRepositoryHooks: false,
    });
    expect(options.instructions).toMatchObject({
      skipCustomInstructions: true,
      onDemandDiscovery: false,
    });
    expect(options.extensionSources).toEqual({
      user: false,
      project: false,
      plugins: false,
      session: false,
    });
    expect(options.state).toMatchObject({
      enableCrossSessionStore: false,
      skipEmbeddingRetrieval: true,
    });
  });
});
