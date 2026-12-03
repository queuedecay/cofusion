import { bytes, serializePrompt, type PromptInput } from "./contracts";

export type Customizations = {
  instructionKB: number;
  mdFiles: number;
  skillKB: number;
  skillLoaded: boolean;
  githubMcp: boolean;
  docsMcp: boolean;
};
export const defaultCustomizations: Customizations = {
  instructionKB: 10,
  mdFiles: 3,
  skillKB: 30,
  skillLoaded: true,
  githubMcp: true,
  docsMcp: false,
};
export const sampleFiles: Record<string, string[]> = {
  "src/auth/session.ts": [
    "export async function renewSession(session: Session) {",
    "  const token = await tokenStore.find(session.userId);",
    "  if (token.expiresAt <= Date.now()) {",
    "    return refreshToken(token);",
    "  }",
    "  return token;",
    "}",
    "",
    "export const SESSION_TTL_MS = 60 * 60 * 1000;",
  ],
  "src/api/middleware.ts": [
    "export async function authenticate(request: Request) {",
    "  const session = await readSession(request);",
    "  if (!session) throw new UnauthorizedError();",
    "  return renewSession(session);",
    "}",
  ],
};
export const snippets = [
  {
    id: "renew",
    path: "src/auth/session.ts",
    start: 1,
    end: 7,
    why: "Session renewal and expiry handling.",
  },
  {
    id: "expiry",
    path: "src/auth/session.ts",
    start: 3,
    end: 9,
    why: "Overlapping expiry logic and session lifetime.",
  },
  {
    id: "middleware",
    path: "src/api/middleware.ts",
    start: 1,
    end: 5,
    why: "The request path that invokes session renewal.",
  },
];
export function snippetText(snippet: (typeof snippets)[number]) {
  return sampleFiles[snippet.path]
    .slice(snippet.start - 1, snippet.end)
    .join("\n");
}
export function retrievedBytes(ids: string[]) {
  const lines = new Map<string, Set<number>>();
  for (const snippet of snippets.filter((item) => ids.includes(item.id))) {
    const included = lines.get(snippet.path) ?? new Set<number>();
    for (let line = snippet.start; line <= snippet.end; line++)
      included.add(line);
    lines.set(snippet.path, included);
  }
  let total = 0;
  for (const [path, included] of lines) {
    const sorted = [...included].sort((a, b) => a - b);
    total += bytes(
      sorted.map((line) => sampleFiles[path][line - 1]).join("\n"),
    );
  }
  return total;
}
export type Contribution = {
  id: string;
  label: string;
  detail: string;
  size: number | null;
  provenance: "measured" | "illustrative" | "unknown";
  color: string;
};
export function contributions(
  input: PromptInput,
  custom: Customizations,
  selected: string[],
  step: number,
): Contribution[] {
  const all: Contribution[] = [];
  if (step >= 0)
    all.push({
      id: "foundation",
      label: "Harness foundation",
      detail:
        "Generic system guidance and built-in tool schemas. Actual runtime content and size are not exposed.",
      size: null,
      provenance: "unknown",
      color: "slate",
    });
  if (step >= 1)
    all.push({
      id: "instructions",
      label: "Applicable instructions",
      detail: `${custom.mdFiles} example .md files sharing a ${custom.instructionKB} KB bundle. File count does not multiply the size.`,
      size: custom.mdFiles ? custom.instructionKB * 1000 : 0,
      provenance: "illustrative",
      color: "violet",
    });
  if (step >= 2)
    all.push(
      {
        id: "skills",
        label: "Selected skill",
        detail: custom.skillLoaded
          ? "An example skill's body loads when relevant. Other available skills stay unloaded."
          : "Available, not loaded. Its body adds no context.",
        size: custom.skillLoaded ? custom.skillKB * 1000 : 0,
        provenance: "illustrative",
        color: "pink",
      },
      {
        id: "mcp",
        label: "MCP tool definitions",
        detail:
          "Illustrative tool schemas, not all data held by a server. Real tools are disabled.",
        size: (Number(custom.githubMcp) + Number(custom.docsMcp)) * 2400,
        provenance: "illustrative",
        color: "amber",
      },
      {
        id: "tool-results",
        label: "Tool results",
        detail:
          "A server's data is not preloaded. Results would join context after a tool call; no real tools run in this showcase.",
        size: 0,
        provenance: "illustrative",
        color: "amber",
      },
    );
  if (step >= 3) {
    all.push({
      id: "prompt",
      label: "Your prompt",
      detail: input.prompt,
      size: bytes(input.prompt),
      provenance: "measured",
      color: "green",
    });
    all.push({
      id: "history",
      label: "Conversation history",
      detail:
        "A fresh session has no previous messages. In a continuing conversation, earlier user messages, assistant responses, and tool results also occupy context.",
      size: 0,
      provenance: "measured",
      color: "slate",
    });
    for (const [index, file] of input.attachments.entries())
      all.push({
        id: `file-${index}`,
        label: file.name,
        detail: file.content,
        size: bytes(file.content),
        provenance: "measured",
        color: "blue",
      });
    all.push({
      id: "wrappers",
      label: "Attachment framing",
      detail:
        "App-added text delimiters around attached content. Not HTTP or runtime serialization overhead.",
      size:
        bytes(serializePrompt(input)) -
        bytes(input.prompt) -
        input.attachments.reduce((sum, file) => sum + bytes(file.content), 0),
      provenance: "measured",
      color: "slate",
    });
  }
  if (step >= 4)
    all.push({
      id: "retrieval",
      label: "Retrieved code snippets",
      detail:
        "Only included fixture lines. Overlapping ranges count once; the index itself is outside context.",
      size: retrievedBytes(selected),
      provenance: "illustrative",
      color: "cyan",
    });
  return all;
}
export const assemblySteps = [
  {
    title: "Lay the foundation",
    label: "Harness",
    description:
      "A prompt does not travel alone. The harness supplies system guidance and tool definitions. Their real contents and sizes are unknown here.",
  },
  {
    title: "Apply the right instructions",
    label: "Instructions",
    description:
      "Applicable instructions shape how an agent works. A repository's entire collection of Markdown files is not automatically included.",
  },
  {
    title: "Make capabilities available",
    label: "Capabilities",
    description:
      "Available is not the same as loaded. Relevant skills may load their instructions; MCP tool definitions describe actions, not a server's entire dataset.",
  },
  {
    title: "Add your part of the story",
    label: "Your input",
    description:
      "Your prompt and explicitly attached text are measurable. This live showcase starts fresh: no earlier conversation or tool results are included.",
  },
  {
    title: "Find the code that matters",
    label: "Semantic index",
    description:
      "In supported surfaces, meaning-based search finds relevant code. Selected snippets enrich context; the reusable index stays outside the model request.",
  },
  {
    title: "Context, ready for takeoff",
    label: "Review",
    description:
      "Review what is measured, what is illustrative, and what remains unknown. Nothing has been sent to Copilot yet.",
  },
];
