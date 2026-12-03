import { z } from "zod";

export const bytes = (text: string) => new TextEncoder().encode(text).length;
export const formatBytes = (size: number) =>
  size < 1000 ? `${size} B` : `${(size / 1000).toFixed(1)} KB`;
export const LIMITS = {
  file: 200_000,
  total: 1_000_000,
  files: 10,
  prompt: 50_000,
};
const text = z
  .string()
  .refine((value) => !value.includes("\0"), "Binary text is not supported.");
export const attachmentSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(160)
      .refine(
        (name) => !/[/\\\u0000-\u001f]/.test(name),
        "Use a plain file name.",
      ),
    content: text.refine(
      (value) => bytes(value) <= LIMITS.file,
      "Each file must be at most 200 KB.",
    ),
  })
  .strict();
export const inputSchema = z
  .object({
    prompt: text
      .refine((value) => value.trim().length > 0, "Enter a prompt.")
      .refine(
        (value) => bytes(value) <= LIMITS.prompt,
        "Prompt must be at most 50 KB.",
      ),
    attachments: z.array(attachmentSchema).max(LIMITS.files),
  })
  .strict()
  .refine(
    (value) =>
      bytes(value.prompt) +
        value.attachments.reduce((sum, file) => sum + bytes(file.content), 0) <=
      LIMITS.total,
    "Prompt and attachments must total at most 1 MB.",
  );
export type PromptInput = z.infer<typeof inputSchema>;
export type Attachment = z.infer<typeof attachmentSchema>;
export const runSchema = z
  .object({
    input: inputSchema,
    tier: z.string().min(1).max(100),
  })
  .strict();

export const patternSchema = z.enum(["single", "cascade", "critique"]);
export type Pattern = z.infer<typeof patternSchema>;
export const phaseSchema = z.object({
  role: z.string(),
  kind: z.string(),
  conditional: z.boolean(),
});
export const routeSchema = z.object({
  pattern: patternSchema,
  primary: z.string(),
  secondary: z.string().nullable(),
  hint: z.string().optional(),
  judge: z.string().optional(),
  repair: z.string().optional(),
  critics: z
    .array(z.object({ model: z.string(), phaseId: z.string() }))
    .optional(),
  phases: z.array(phaseSchema),
  latency: z.number().optional(),
  scores: z.record(z.string(), z.number()).optional(),
});
export type Route = z.infer<typeof routeSchema>;
export const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("routing") }),
  z.object({ type: z.literal("route"), route: routeSchema }),
  z.object({
    type: z.literal("phase"),
    id: z.string(),
    kind: z.string(),
    role: z.string(),
    model: z.string(),
    status: z.enum(["running", "succeeded", "failed", "cancelled"]),
  }),
  z.object({
    type: z.literal("fallback"),
    model: z.string(),
    reason: z.string(),
  }),
  z.object({
    type: z.literal("complete"),
    outcome: z.string(),
    model: z.string().nullable(),
    inputTokens: z.number(),
    outputTokens: z.number(),
  }),
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("end") }),
]);
export type AppEvent = z.infer<typeof eventSchema>;
export const connectionSchema = z.object({
  available: z.boolean(),
  message: z.string(),
  tiers: z.array(
    z.object({ id: z.string(), name: z.string(), description: z.string() }),
  ),
});
export type Connection = z.infer<typeof connectionSchema>;

export function serializePrompt(input: PromptInput): string {
  return (
    input.prompt +
    input.attachments
      .map(
        (file) =>
          `\n\n<attached-text name=${JSON.stringify(file.name)}>\n${file.content}\n</attached-text>`,
      )
      .join("")
  );
}

export function livePayload(input: PromptInput, tier: string) {
  return {
    input: {
      prompt: input.prompt,
      attachments: input.attachments.map(({ name, content }) => ({
        name,
        content,
      })),
    },
    tier,
  };
}
