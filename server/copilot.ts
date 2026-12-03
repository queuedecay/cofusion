import {
  CopilotClient,
  RuntimeConnection,
  type CopilotSession,
  type CreateSessionOptions,
} from "@microsoft/copilot-sdk";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppEvent, Connection, PromptInput } from "../shared/contracts";
import { serializePrompt } from "../shared/contracts";
import { normalize } from "./normalize";

async function deadline<T>(operation: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Operation timed out.")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function restrictedOptions(directory: string): CreateSessionOptions {
  return {
    workingDirectory: directory,
    configDirectory: directory,
    enableConfigDiscovery: false,
    tools: { availableTools: [] },
    permissions: { onRequest: () => ({ kind: "denied-by-rules", rules: [] }) },
    instructions: {
      skipCustomInstructions: true,
      onDemandDiscovery: false,
      directories: [],
    },
    skills: { enabled: false, directories: [], includedBuiltinSkills: [] },
    agents: { definitions: [], includedBuiltinAgents: [], directories: [] },
    hooks: {
      enableHostHooks: false,
      enableRepositoryHooks: false,
      directories: [],
    },
    mcp: { servers: {}, enableApps: false },
    extensions: { enabled: false },
    extensionSources: {
      user: false,
      project: false,
      plugins: false,
      session: false,
    },
    plugins: { directories: [] },
    git: { enableHostGitOperations: false, coauthorEnabled: false },
    state: {
      infiniteSessions: { enabled: false },
      skipEmbeddingRetrieval: true,
      embeddingCacheStorage: "in-memory",
      enableCrossSessionStore: false,
    },
    events: { streaming: false, includeSubAgentStreamingEvents: false },
  };
}

export class CopilotService {
  private client?: CopilotClient;
  private directory?: string;
  private connected?: Connection;
  private connecting?: Promise<Connection>;
  private busy = false;
  private closing = false;
  private cancelActive?: () => void;

  async connect(): Promise<Connection> {
    if (this.closing) throw new Error("The runtime is shutting down.");
    if (this.busy) throw new Error("A live run is already active.");
    if (this.connected) return this.connected;
    if (this.connecting) return this.connecting;
    this.connecting = this.initialize();
    try {
      return await this.connecting;
    } finally {
      this.connecting = undefined;
    }
  }

  private async initialize(): Promise<Connection> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      this.directory = await mkdtemp(join(tmpdir(), "cofusion-"));
      this.client = new CopilotClient({
        mode: "empty",
        runtime: RuntimeConnection.forSpawnedStdio({
          baseDirectory: this.directory,
          workingDirectory: this.directory,
        }),
        github: { useLoggedInUser: true },
        plugins: { builtinDirectories: [] },
      });
      const client = this.client;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Runtime connection timed out.")),
          30_000,
        );
      });
      const result = await Promise.race([this.discover(client), timeout]);
      if (result.available) this.connected = result;
      else await this.dispose();
      return result;
    } catch (error) {
      console.error(
        "Copilot connection failed:",
        error instanceof Error ? error.name : "UnknownError",
      );
      await this.dispose();
      return {
        available: false,
        tiers: [],
        message:
          error instanceof Error && error.message === "CATALOG_NETWORK"
            ? "Copilot authentication succeeded, but its model catalog could not be reached (network/DNS). Check this host's network access, then reconnect. Live Fusion availability is unverified; Demo remains available."
            : "Cannot connect to a compatible Copilot runtime or discover its model catalog. Check the host runtime, sign-in, and Copilot access, then retry. Demo remains available.",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async discover(client: CopilotClient): Promise<Connection> {
    await client.start();
    const auth = await client.getAuthStatus();
    if (!auth.isAuthenticated)
      return {
        available: false,
        tiers: [],
        message:
          "Copilot is not signed in on this host. Run `copilot login` on the host or supply COPILOT_GITHUB_TOKEN, then retry.",
      };
    const catalog = await client.rpc.models.list({}).catch((error: unknown) => {
      if (
        error instanceof Error &&
        /dns|ENOTFOUND|network|Connect|fetch failed/i.test(error.message)
      )
        throw new Error("CATALOG_NETWORK");
      throw error;
    });
    const tiers = (catalog.auto?.tiers ?? [])
      .filter(
        (tier) =>
          tier.fusionTier &&
          tier.status.enabled &&
          tier.status.pickerVisible !== false,
      )
      .map((tier) => ({
        id: tier.id,
        name: tier.displayName,
        description: tier.description,
      }));
    return {
      available: tiers.length > 0,
      tiers,
      message: tiers.length
        ? "Connected to Copilot. Fusion preferences are account-discovered; routing telemetry is verified only when a live run emits it."
        : "This runtime/account advertises no enabled Fusion preferences. Check Copilot access or use the labeled demo.",
    };
  }

  async run(
    input: PromptInput,
    tier: string,
    emit: (event: AppEvent) => void,
    signal: AbortSignal,
  ) {
    if (this.busy) throw new Error("A live run is already active.");
    if (!this.client || !this.connected?.tiers.some((item) => item.id === tier))
      throw new Error(
        "Connect and select an available Fusion preference first.",
      );
    this.busy = true;
    const client = this.client;
    let session: CopilotSession | undefined;
    let unsubscribe: (() => void) | undefined;
    let sawRoute = false;
    let sawFallback = false;
    let finished = false;
    let timedOut = false;
    let resolveDone: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const cancel = () => {
      finished = true;
      resolveDone();
    };
    this.cancelActive = cancel;
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      cancel();
    }, 120_000);
    try {
      if (signal.aborted) return;
      session = await deadline(
        client.createSession({
          ...restrictedOptions(this.directory!),
          model: "auto",
          github: { capi: { autoTier: tier } },
        }),
        30_000,
      );
      if (signal.aborted || finished) return;
      const [metadata, servers] = await deadline(
        Promise.all([
          session.rpc.tools.getCurrentMetadata(),
          session.rpc.mcp.list(),
        ]),
        10_000,
      );
      if (signal.aborted || finished) return;
      if (metadata.tools?.length || servers.servers.length)
        throw new Error("Runtime could not enforce a no-tools session.");
      unsubscribe = session.on((event) => {
        if (finished) return;
        const normalized = normalize(event);
        if (normalized) {
          sawRoute ||= normalized.type === "route";
          sawFallback ||= normalized.type === "fallback";
          emit(normalized);
          if (normalized.type === "error") cancel();
        }
        if (event.type === "session.idle") resolveDone();
      });
      await deadline(session.send({ prompt: serializePrompt(input) }), 30_000);
      await done;
      if (timedOut)
        emit({
          type: "error",
          message: "The live run reached its two-minute limit and was stopped.",
        });
      else if (!signal.aborted && !sawRoute && !sawFallback && !finished)
        emit({
          type: "error",
          message:
            "The request ended without Fusion routing telemetry. No model or pattern can be verified. You can explicitly switch to Demo.",
        });
    } finally {
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      this.cancelActive = undefined;
      unsubscribe?.();
      try {
        if (session) {
          const current = session;
          await deadline(
            (async () => {
              await current.abort();
              await current.disconnect();
              await client.deleteSession(current.sessionId);
            })(),
            5000,
          );
        } else {
          await this.dispose();
        }
      } catch {
        console.error("Copilot cleanup failed; disposing the owned runtime.");
        await this.dispose();
        emit({
          type: "error",
          message:
            "Session cleanup failed; the owned runtime was stopped. Reconnect before another live run.",
        });
      } finally {
        this.busy = false;
      }
    }
  }

  private async dispose() {
    this.connected = undefined;
    const client = this.client;
    const directory = this.directory;
    this.client = undefined;
    this.directory = undefined;
    if (client) {
      try {
        const errors = await deadline(client.stop(), 5000);
        if (errors.length) throw new Error("Runtime shutdown reported errors.");
      } catch {
        console.error(
          "Graceful Copilot shutdown failed; terminating the owned runtime.",
        );
        await deadline(client.forceStop(), 5000);
      }
    }
    if (directory) await rm(directory, { recursive: true, force: true });
  }

  async close() {
    this.closing = true;
    this.cancelActive?.();
    await this.dispose();
  }
}
