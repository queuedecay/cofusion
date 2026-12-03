import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionEvent } from "@microsoft/copilot-sdk";
import type { AppEvent } from "../shared/contracts";

const runtime = vi.hoisted(() => {
  const listeners = new Set<(event: SessionEvent) => void>();
  const session = {
    sessionId: "test-session",
    rpc: {
      tools: { getCurrentMetadata: vi.fn() },
      mcp: { list: vi.fn() },
    },
    on: vi.fn((listener: (event: SessionEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    send: vi.fn(),
    abort: vi.fn(),
    disconnect: vi.fn(),
  };
  return {
    listeners,
    session,
    start: vi.fn(),
    stop: vi.fn(),
    forceStop: vi.fn(),
    auth: vi.fn(),
    catalog: vi.fn(),
    createSession: vi.fn(),
    deleteSession: vi.fn(),
  };
});

vi.mock("@microsoft/copilot-sdk", () => ({
  CopilotClient: class {
    start = runtime.start;
    stop = runtime.stop;
    forceStop = runtime.forceStop;
    getAuthStatus = runtime.auth;
    rpc = { models: { list: runtime.catalog } };
    createSession = runtime.createSession;
    deleteSession = runtime.deleteSession;
  },
  RuntimeConnection: {
    forSpawnedStdio: (options: unknown) => options,
  },
}));

import { CopilotService } from "../server/copilot";

const services: CopilotService[] = [];
const input = { prompt: "Explain this text.", attachments: [] };
const envelope = {
  id: "event",
  parentId: null,
  timestamp: "2026-12-03T00:00:00Z",
};
const idle: SessionEvent = {
  ...envelope,
  type: "session.idle",
  ephemeral: true,
  data: {},
};
function emit(event: SessionEvent) {
  for (const listener of runtime.listeners) listener(event);
}
beforeEach(() => {
  vi.resetAllMocks();
  runtime.listeners.clear();
  runtime.start.mockResolvedValue(undefined);
  runtime.stop.mockResolvedValue([]);
  runtime.auth.mockResolvedValue({ isAuthenticated: true });
  runtime.catalog.mockResolvedValue({
    models: [],
    auto: {
      tiers: [
        {
          id: "opaque-preference",
          displayName: "Fusion example",
          description: "Test",
          fusionTier: "standard",
          status: { enabled: true },
        },
        {
          id: "disabled",
          displayName: "Disabled",
          description: "",
          fusionTier: "max",
          status: { enabled: false },
        },
      ],
    },
  });
  runtime.session.rpc.tools.getCurrentMetadata.mockResolvedValue({ tools: [] });
  runtime.session.rpc.mcp.list.mockResolvedValue({ servers: [] });
  runtime.createSession.mockResolvedValue(runtime.session);
  runtime.session.abort.mockResolvedValue(undefined);
  runtime.session.disconnect.mockResolvedValue(undefined);
  runtime.deleteSession.mockResolvedValue(undefined);
  runtime.session.send.mockImplementation(async () => {
    emit(idle);
    return "message";
  });
});
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.close()));
});
async function connected() {
  const service = new CopilotService();
  services.push(service);
  const status = await service.connect();
  expect(status.available).toBe(true);
  expect(status.tiers.map((tier) => tier.id)).toEqual(["opaque-preference"]);
  return service;
}

describe("SDK run lifecycle with a controlled runtime", () => {
  it("uses the exact advertised preference and reports missing routing metadata", async () => {
    const service = await connected();
    const events: AppEvent[] = [];
    await service.run(
      input,
      "opaque-preference",
      (event) => events.push(event),
      new AbortController().signal,
    );
    expect(runtime.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "auto",
        github: { capi: { autoTier: "opaque-preference" } },
        tools: { availableTools: [] },
      }),
    );
    expect(events).toEqual([
      expect.objectContaining({
        type: "error",
        message: expect.stringContaining("without Fusion routing telemetry"),
      }),
    ]);
    expect(runtime.deleteSession).toHaveBeenCalledWith("test-session");
    expect(runtime.listeners.size).toBe(0);
  });
  it("rejects unadvertised preferences without creating a session", async () => {
    const service = await connected();
    await expect(
      service.run(input, "disabled", () => {}, new AbortController().signal),
    ).rejects.toThrow("available Fusion preference");
    expect(runtime.createSession).not.toHaveBeenCalled();
  });
  it("does not submit after cancellation during capability inspection", async () => {
    const service = await connected();
    let release: (value: { tools: [] }) => void = () => {};
    runtime.session.rpc.tools.getCurrentMetadata.mockReturnValue(
      new Promise<{ tools: [] }>((resolve) => {
        release = resolve;
      }),
    );
    const controller = new AbortController();
    const run = service.run(
      input,
      "opaque-preference",
      () => {},
      controller.signal,
    );
    await vi.waitFor(() =>
      expect(runtime.session.rpc.tools.getCurrentMetadata).toHaveBeenCalled(),
    );
    controller.abort();
    release({ tools: [] });
    await run;
    expect(runtime.session.send).not.toHaveBeenCalled();
    expect(runtime.session.abort).toHaveBeenCalled();
    expect(runtime.deleteSession).toHaveBeenCalled();
  });
  it("fails closed when the runtime still offers tools", async () => {
    const service = await connected();
    runtime.session.rpc.tools.getCurrentMetadata.mockResolvedValue({
      tools: [{ name: "shell" }],
    });
    await expect(
      service.run(
        input,
        "opaque-preference",
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toThrow("no-tools session");
    expect(runtime.session.send).not.toHaveBeenCalled();
    expect(runtime.deleteSession).toHaveBeenCalled();
  });
  it("streams only normalized route metadata, even without completion events", async () => {
    const service = await connected();
    runtime.session.send.mockImplementation(async () => {
      emit({
        ...envelope,
        type: "session.fusion_resolved",
        data: {
          contractVersion: 1,
          fusionId: "fusion",
          turnId: "turn",
          syntheticModel: "auto",
          policy: "test",
          pattern: "single",
          primaryModel: "actual-reported-model",
          secondaryModel: null,
          fallbackModel: "fallback",
          followUpModel: "followup",
        },
      });
      emit(idle);
      return "message";
    });
    const events: AppEvent[] = [];
    await service.run(
      input,
      "opaque-preference",
      (event) => events.push(event),
      new AbortController().signal,
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "route",
      route: {
        primary: "actual-reported-model",
        pattern: "single",
        phases: [],
      },
    });
  });
  it("cancels a request waiting for idle and disposes its session", async () => {
    const service = await connected();
    runtime.session.send.mockResolvedValue("message");
    const controller = new AbortController();
    const run = service.run(
      input,
      "opaque-preference",
      () => {},
      controller.signal,
    );
    await vi.waitFor(() => expect(runtime.session.send).toHaveBeenCalled());
    controller.abort();
    await run;
    expect(runtime.session.abort).toHaveBeenCalled();
    expect(runtime.session.disconnect).toHaveBeenCalled();
    expect(runtime.deleteSession).toHaveBeenCalled();
  });
});
