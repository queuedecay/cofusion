import type { AppEvent, Route } from "./contracts";

export type RunState = {
  status: "idle" | "running" | "ended";
  route?: Route;
  events: AppEvent[];
  error?: string;
};
export const initialRun: RunState = { status: "idle", events: [] };
export function runReducer(
  state: RunState,
  event: AppEvent | { type: "reset" } | { type: "start" },
): RunState {
  if (event.type === "reset") return initialRun;
  if (event.type === "start") return { status: "running", events: [] };
  if (state.status !== "running") return state;
  return {
    ...state,
    events: [...state.events, event],
    ...(event.type === "route" ? { route: event.route } : {}),
    ...(event.type === "error" ? { error: event.message } : {}),
    ...(event.type === "end" ? { status: "ended" } : {}),
  };
}
