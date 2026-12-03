import type { SessionEvent } from "@microsoft/copilot-sdk";
import type { AppEvent } from "../shared/contracts";

export function normalize(event: SessionEvent): AppEvent | undefined {
  if (event.agentId) return;
  switch (event.type) {
    case "session.fusion_route_started":
      return { type: "routing" };
    case "session.fusion_resolved": {
      const data = event.data;
      return {
        type: "route",
        route: {
          pattern: data.pattern,
          primary: data.primaryModel,
          secondary: data.secondaryModel,
          hint: data.hint,
          judge: data.judgeModel,
          repair: data.repairModel,
          critics: data.critics?.map(({ model, phaseId }) => ({
            model,
            phaseId,
          })),
          phases: (data.phasePlan ?? []).map(({ kind, role, conditional }) => ({
            kind,
            role,
            conditional,
          })),
          latency: data.routingLatencyMs,
          scores: data.scores
            ? {
                reasoning: data.scores.reasoning,
                codeGen: data.scores.codeGen,
                debugging: data.scores.debugging,
                toolUse: data.scores.toolUse,
              }
            : undefined,
        },
      };
    }
    case "session.fusion_route_failed":
      return {
        type: "fallback",
        model: event.data.fallbackModel,
        reason: event.data.reason,
      };
    case "assistant.fusion_phase_started":
      return {
        type: "phase",
        id: event.data.phaseId,
        model: event.data.model,
        kind: event.data.phaseKind,
        role: event.data.role,
        status: "running",
      };
    case "assistant.fusion_phase_completed":
    case "assistant.fusion_phase_failed":
      return {
        type: "phase",
        id: event.data.phaseId,
        model: event.data.model,
        kind: event.data.phaseKind,
        role: event.data.role,
        status: event.data.status,
      };
    case "session.fusion_completed":
      return {
        type: "complete",
        outcome: event.data.outcome,
        model: event.data.finalSourceModel,
        inputTokens: event.data.inputTokens,
        outputTokens: event.data.outputTokens,
      };
    case "session.error":
      return {
        type: "error",
        message:
          "Copilot reported a session error. Check your sign-in, model access, and runtime compatibility, then retry.",
      };
  }
}
