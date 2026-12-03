import { describe, expect, it } from "vitest";
import {
  bytes,
  inputSchema,
  livePayload,
  serializePrompt,
} from "../shared/contracts";
import {
  contributions,
  defaultCustomizations,
  retrievedBytes,
  sampleFiles,
} from "../shared/context";

const input = {
  prompt: "Fix session refresh 🚀",
  attachments: [{ name: "notes.md", content: "café\nsession" }],
};
describe("measured context and validation", () => {
  it("counts multibyte UTF-8 and delimiter overhead separately", () => {
    const layers = contributions(input, defaultCustomizations, ["renew"], 5);
    const measured = layers.filter((layer) => layer.provenance === "measured");
    expect(bytes("🚀")).toBe(4);
    expect(measured.reduce((sum, layer) => sum + (layer.size ?? 0), 0)).toBe(
      bytes(serializePrompt(input)),
    );
    expect(layers.find((layer) => layer.id === "foundation")?.size).toBeNull();
    expect(
      layers.find((layer) => layer.id === "wrappers")?.size,
    ).toBeGreaterThan(0);
  });
  it("removes file content and framing when an attachment is removed", () => {
    const without = { ...input, attachments: [] };
    const measured = contributions(
      without,
      defaultCustomizations,
      [],
      5,
    ).filter((layer) => layer.provenance === "measured");
    expect(measured.reduce((sum, layer) => sum + (layer.size ?? 0), 0)).toBe(
      bytes(input.prompt),
    );
    expect(measured.find((layer) => layer.id === "file-0")).toBeUndefined();
  });
  it("rejects empty prompts, binary data, path names, oversized files and aggregate size", () => {
    expect(
      inputSchema.safeParse({ prompt: "  ", attachments: [] }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({
        ...input,
        attachments: [{ name: "../secret.md", content: "x" }],
      }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({
        ...input,
        attachments: [{ name: "binary.txt", content: "a\0b" }],
      }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({
        ...input,
        attachments: [{ name: "large.md", content: "🚀".repeat(50_001) }],
      }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({
        ...input,
        attachments: Array.from({ length: 6 }, () => ({
          name: "text.md",
          content: "x".repeat(180_000),
        })),
      }).success,
    ).toBe(false);
    expect(
      inputSchema.safeParse({
        ...input,
        attachments: Array.from({ length: 11 }, () => ({
          name: "text.md",
          content: "ok",
        })),
      }).success,
    ).toBe(false);
  });
});
describe("illustrative assembly", () => {
  it("does not accumulate layers on replay or backtracking", () => {
    const first = contributions(input, defaultCustomizations, ["renew"], 5);
    contributions(input, defaultCustomizations, ["renew"], 2);
    expect(contributions(input, defaultCustomizations, ["renew"], 5)).toEqual(
      first,
    );
    expect(
      contributions(input, defaultCustomizations, ["renew"], 1).some(
        (layer) => layer.id === "prompt",
      ),
    ).toBe(false);
  });
  it("counts only a loaded skill and applicable instruction bundle", () => {
    const layers = contributions(
      input,
      { ...defaultCustomizations, skillLoaded: false, mdFiles: 0 },
      [],
      5,
    );
    expect(layers.find((layer) => layer.id === "skills")?.size).toBe(0);
    expect(layers.find((layer) => layer.id === "instructions")?.size).toBe(0);
    expect(
      contributions(
        input,
        { ...defaultCustomizations, mdFiles: 50 },
        [],
        5,
      ).find((layer) => layer.id === "instructions")?.size,
    ).toBe(10_000);
  });
  it("counts included fixture lines, deduplicating repeated and overlapping ranges", () => {
    expect(retrievedBytes([])).toBe(0);
    expect(retrievedBytes(["renew", "renew"])).toBe(retrievedBytes(["renew"]));
    expect(retrievedBytes(["renew", "expiry"])).toBe(
      bytes(sampleFiles["src/auth/session.ts"].join("\n")),
    );
    expect(
      contributions(input, defaultCustomizations, [], 5).find(
        (layer) => layer.id === "retrieval",
      )?.size,
    ).toBe(0);
  });
  it("never serializes customizations, retrieval or unexpected input fields into live payloads", () => {
    const enriched = {
      ...input,
      customizations: defaultCustomizations,
      index: sampleFiles,
      selected: ["renew"],
    };
    expect(livePayload(enriched, "advertised-tier")).toEqual({
      input,
      tier: "advertised-tier",
    });
    expect(
      JSON.stringify(livePayload(enriched, "advertised-tier")),
    ).not.toContain("customizations");
    expect(serializePrompt(enriched)).not.toContain("renewSession");
  });
});
