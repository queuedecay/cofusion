import {
  connectionSchema,
  eventSchema,
  livePayload,
  type AppEvent,
  type PromptInput,
} from "../shared/contracts";

let token: string | undefined;
async function protection() {
  if (!token) {
    const response = await fetch("/api/bootstrap");
    if (!response.ok)
      throw new Error("Cannot reach the local CoFusion backend.");
    const data: unknown = await response.json();
    if (
      !data ||
      typeof data !== "object" ||
      !("token" in data) ||
      typeof data.token !== "string"
    )
      throw new Error("Invalid backend handshake.");
    token = data.token;
  }
  return token;
}
async function post(path: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CoFusion-Token": await protection(),
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const result: unknown = await response.json();
    throw new Error(
      result &&
        typeof result === "object" &&
        "error" in result &&
        typeof result.error === "string"
        ? result.error
        : `Local API returned ${response.status}.`,
    );
  }
  return response;
}
export async function connect() {
  return connectionSchema.parse(await (await post("/api/connect", {})).json());
}
export async function streamRun(
  input: PromptInput,
  tier: string,
  signal: AbortSignal,
  emit: (event: AppEvent) => void,
) {
  const response = await post("/api/run", livePayload(input, tier), signal);
  if (!response.body)
    throw new Error("Streaming is unavailable in this browser.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let ended = false;
  function line(value: string) {
    if (!value.trim()) return;
    const event = eventSchema.parse(JSON.parse(value));
    ended ||= event.type === "end";
    emit(event);
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      let end: number;
      while ((end = pending.indexOf("\n")) >= 0) {
        line(pending.slice(0, end));
        pending = pending.slice(end + 1);
      }
      if (done) break;
    }
    if (pending) line(pending);
    if (!ended)
      throw new Error("The event stream disconnected before the run ended.");
  } finally {
    reader.releaseLock();
  }
}
