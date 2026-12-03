# CoFusion

A local, interactive field guide to a prompt's journey: composition, harness
customizations, growing context, semantic retrieval, and Copilot Fusion model
routing and orchestration. The experience ends with a familiar "session begins"
reveal, not a continuing chat.

**Copilot Fusion is a cloud service.** This app and its Copilot SDK/runtime run
locally; live routing and orchestration use GitHub Copilot's cloud service.
Optional local-model execution in supported Copilot products does not make the
Fusion routing service local.

## Run locally

Requires Node.js **22.12+** (Node 24 LTS recommended) and npm. The pinned
`@microsoft/copilot-sdk` release includes platform-specific runtime artifacts;
an existing CLI can be selected with `COPILOT_CLI_PATH`. Its API must be
compatible with SDK 2.0.6, including restricted empty-mode sessions and Fusion
events.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:4317**. The server binds only to loopback. `PORT` can
select another unprivileged port. When running on a remote host, use an SSH
loopback tunnel with the same local and remote port; sign-in and file access
occur on that host. Do not expose this single-user app through a public proxy.

```sh
npm run build
npm start
```

Development serves Vite through the same Node server as the API. Frontend edits
are served on refresh; restart the command after backend changes.

## Two explicit modes

**Demo** is the default. After loading the app, the walkthrough needs no network
access or Copilot sign-in and makes no SDK requests. Choose Single, Cascade
(with or without escalation), or Critique at the cloud-boundary step. Model
labels, retrieval examples, and execution events are authored simulations,
not actual Fusion decisions or a predictive routing algorithm.

**Live SDK** uses the host's existing Copilot authentication, including stored
credentials/`gh` sign-in where supported by the runtime. Sign in using
`copilot login` on that host, or provide `COPILOT_GITHUB_TOKEN` through the
environment. Never put tokens in source files or browser inputs.

1. Choose Live SDK and **Connect local Copilot**.
2. Select an account-advertised Fusion preference.
3. Compose and walk through context assembly without sending a prompt.
4. Review the disclosure, then explicitly **Send to Fusion**.

Connecting checks authentication and fetches the account's model catalog; it
does not send your prompt. A live submission consumes the user's Copilot usage
and sends the prompt, explicitly attached text, and app-added attachment
delimiters to Copilot. The runtime can add its own unmeasured instructions.
Real tools, commands, file edits, MCP connections, skills, hooks, and ambient
repository configuration are disabled by the restricted session configuration.

Only allowlisted routing/phase metadata reaches the browser. Actual reported
models, patterns, conditional phases, hints, and aggregate usage are distinguished
from educational copy. Private reasoning, intermediate drafts, and generated
answers are not displayed. An empty phase plan for Single is valid.

SDK Fusion events are experimental. Missing authentication, an unreachable
catalog, no advertised Fusion preferences, routing fallback, missing telemetry,
and runtime incompatibility are explicit states. **Live never silently falls
back to Demo.** Supported routing preferences are discovered, not inferred from
model names. Next/back replays presentation state without resubmitting a prompt.
Cancel or Restart stops the local run; already incurred cloud usage still
applies. Runs are limited to two minutes and one concurrent request.

### Current live-verification limitation

During development on this host, the actual SDK runtime started and
authentication succeeded, but the Copilot model-catalog request failed because
its service hostname could not be resolved. Consequently, a real Fusion route
and phase stream could not be verified here. The app reports this network/DNS
limitation and keeps Demo separate. Fixture/API tests do not establish that
live Fusion was exercised.

## What the context diagram means

The six assembly steps are a **teaching sequence**, not an observation of
Copilot's private prompt contents, exact serialization, or internal ordering.

| Track                        | Meaning                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Measured app input           | UTF-8 prompt and attachment content, plus separately measured app-added text delimiters. Fresh conversation history is empty. |
| Illustrative harness context | Synthetic instruction/skill bundle sizes, example MCP definitions, and selected code snippets from an authored fixture.       |
| Unknown runtime additions    | Actual system instructions, tool metadata, and other runtime overhead not exposed by supported APIs. Unknown is not zero.     |

1 KB means **1,000 bytes**. Instruction file count divides a bundle; it does not
multiply the selected bundle size. Available-but-unloaded skills contribute no
body content. MCP definitions are not all the server's data, and tool results
only become context after calls. The real showcase permits no tools.

Bars grow against labeled **display scales**, not model limits; the two tracks
have independent scales. No real context-window percentage or token estimate is
fabricated. Bytes are not tokens or model-selection thresholds. Any usage
shown in Live is runtime-reported aggregate usage, not a per-layer breakdown.
Fusion has no context window of its own.

The semantic-index scene illustrates **codebase → external index → retrieval →
included snippets**. Only selected unique fixture lines count; overlapping
ranges count once. The entire index, repository, and unselected results do not
become model context. No repository is read, uploaded, embedded, or searched.
Retrieved fixture snippets and all simulated customizations are excluded from
live SDK payloads.

Index availability, freshness, permissions, and content policies vary by Copilot
surface. Public documentation describes indexing for Copilot Chat on GitHub and
VS Code, and semantic search for Copilot cloud agent; that does not establish
index access for this local SDK session. Retrieval can enrich a request before
inference or happen later through agent tool calls. Later turns/tool results can
grow context, and long sessions can compact history; this app simulates neither
live retrieval nor compaction.

## Privacy and local boundaries

- Prompts and files stay in browser memory until a live submission; there is no
  app database, local-storage history, or app logging of request content.
- Attach at most 10 UTF-8 text/code files, each at most 200 KB. Prompt limit:
  50 KB. Aggregate prompt/file limit: 1 MB. HTTP JSON body limit: 2 MB; escaping
  can make a text payload larger on the wire. Invalid input is rejected rather
  than silently truncated.
- File names are display metadata, not trusted host paths. File contents are
  untrusted context, not permission to execute commands.
- Each app-owned runtime uses an isolated temporary Copilot home/working
  directory. The runtime may journal live content there while a run is active;
  sessions are deleted after runs and the directory is removed on clean
  shutdown. A crash/forced host termination may leave temporary `cofusion-*`
  directories. This is not a guarantee of zero disk persistence.
- Loopback host/origin checks and a same-origin request token protect the API;
  it does not enable CORS. This is not isolation from other trusted users or
  processes on the same host.
- Live cloud processing follows the user's Copilot subscription and GitHub's
  policies. Tokens are never returned to the browser or written by this app.

## Development

```sh
npm test
npm run typecheck
npm run build
npm run format:check
```

For repeatable desktop/mobile browser checks (after building):

```sh
npx playwright install chromium
npm run test:e2e
```

The browser suite starts its own loopback server on port 4318. Its Live-mode
scenarios use explicitly controlled API fixtures; they do not consume Copilot
usage or establish real Fusion availability.

Tests cover context provenance/UTF-8 accounting, selective loading, retrieval
deduplication, payload separation, routing normalization, phase-free Single,
parallel critique, conditional escalation, cancellation, and local API controls.
The interface supports keyboard navigation, narrow layouts, and reduced motion.

## Public sources

- [Copilot Fusion](https://docs.github.com/en/copilot/concepts/models/copilot-fusion)
- [Context management](https://docs.github.com/en/copilot/concepts/prompting-and-context/context-management)
- [Agent skills](https://docs.github.com/en/copilot/concepts/customizations/agent-skills)
- [Repository indexing](https://docs.github.com/en/copilot/concepts/prompting-and-context/repository-indexing)
- [Copilot SDK](https://github.com/github/copilot-sdk)

An educational explorer, not an official GitHub product.
