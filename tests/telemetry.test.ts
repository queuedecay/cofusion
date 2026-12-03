import { describe, expect, it } from "vitest";
import type { SessionEvent } from "@microsoft/copilot-sdk";
import { normalize } from "../server/normalize";
import { demoEvents } from "../shared/demo";
import { eventSchema, type Pattern } from "../shared/contracts";
import { initialRun, runReducer } from "../shared/journey";

const envelope = {
  id: "event-1",
  parentId: null,
  timestamp: "2026-12-02T00:00:00Z",
};
const resolved: Extract<SessionEvent, { type: "session.fusion_resolved" }> = {
  ...envelope,
  type: "session.fusion_resolved",
  data: {
    contractVersion: 1,
    fusionId: "fusion-1",
    turnId: "turn-1",
    syntheticModel: "auto",
    policy: "test",
    pattern: "single",
    primaryModel: "reported-model",
    secondaryModel: null,
    fallbackModel: "fallback",
    followUpModel: "followup",
  },
};
describe("observed telemetry normalization", () => {
  it("accepts a route-only phase-free Single without inventing phase events", () => {
    const event = normalize(resolved);
    expect(event).toEqual({
      type: "route",
      route: expect.objectContaining({
        primary: "reported-model",
        pattern: "single",
        phases: [],
      }),
    });
    const state = runReducer(runReducer(initialRun, { type: "start" }), event!);
    expect(state.route?.primary).toBe("reported-model");
    expect(state.status).toBe("running");
    expect(state.events.some((item) => item.type === "complete")).toBe(false);
  });
  it("preserves repeated-model independent critics and conditional phases", () => {
    const event = normalize({
      ...resolved,
      data: {
        ...resolved.data,
        pattern: "critique",
        critics: [
          { model: "same-model", phaseId: "a" },
          { model: "same-model", phaseId: "b" },
        ],
        phasePlan: [
          {
            kind: "critic",
            role: "Review",
            conditional: true,
            scope: "review",
          },
        ],
      },
    });
    expect(event?.type === "route" && event.route.critics).toHaveLength(2);
    expect(event?.type === "route" && event.route.phases[0].conditional).toBe(
      true,
    );
  });
  it("reports fallback separately without claiming a pattern", () => {
    const event = normalize({
      ...envelope,
      type: "session.fusion_route_failed",
      data: {
        attemptId: "attempt",
        fallbackModel: "fallback-model",
        policy: "test",
        reason: "unavailable",
        syntheticModel: "auto",
      },
    });
    expect(event).toEqual({
      type: "fallback",
      model: "fallback-model",
      reason: "unavailable",
    });
    expect(
      runReducer(runReducer(initialRun, { type: "start" }), event!).route,
    ).toBeUndefined();
  });
  it("ignores private assistant output and subagent routes", () => {
    expect(
      normalize({
        ...envelope,
        type: "assistant.message",
        data: { messageId: "m", content: "private draft" },
      }),
    ).toBeUndefined();
    expect(normalize({ ...resolved, agentId: "subagent" })).toBeUndefined();
  });
  it("does not leak unknown future telemetry fields into the browser event", () => {
    const parsed = eventSchema.parse({
      type: "route",
      route: {
        pattern: "single",
        primary: "m",
        secondary: null,
        phases: [],
        privateFutureField: "secret",
      },
      unknown: true,
    });
    expect(JSON.stringify(parsed)).not.toContain("secret");
  });
});
describe("journey event state", () => {
  it.each<Pattern>(["single", "cascade", "critique"])(
    "replays an explicitly simulated %s route",
    (pattern) => {
      const events = demoEvents(pattern);
      const state = events.reduce(
        runReducer,
        runReducer(initialRun, { type: "start" }),
      );
      expect(state.route?.pattern).toBe(pattern);
      expect(state.route?.primary).toContain("Example");
      expect(state.status).toBe("ended");
    },
  );
  it("clears stale routes on restart and ignores late events after cancellation", () => {
    let state = runReducer(initialRun, { type: "start" });
    state = runReducer(state, { type: "end" });
    state = runReducer(state, normalize(resolved)!);
    expect(state.route).toBeUndefined();
    expect(runReducer(state, { type: "reset" })).toEqual(initialRun);
  });
  it("can illustrate escalation without claiming the repair always runs", () => {
    const accepted = demoEvents("cascade");
    const escalated = demoEvents("cascade", true);
    expect(
      accepted.some(
        (event) => event.type === "phase" && event.kind === "repair",
      ),
    ).toBe(false);
    expect(
      escalated.some(
        (event) => event.type === "phase" && event.kind === "repair",
      ),
    ).toBe(true);
    expect(escalated.find((event) => event.type === "complete")).toMatchObject({
      model: "Example · stronger model",
    });
  });
  it("starts independent critics before either completes", () => {
    const critics = demoEvents("critique").filter(
      (event) => event.type === "phase" && event.kind === "critic",
    );
    expect(
      critics.map((event) => event.type === "phase" && event.status),
    ).toEqual(["running", "running", "succeeded", "succeeded"]);
  });
});
