import type { AppEvent, Pattern, Route } from "./contracts";

export const patternCopy: Record<
  Pattern,
  { title: string; description: string }
> = {
  single: {
    title: "Single",
    description:
      "One model handles the task. No extra review calls are added to this example.",
  },
  cascade: {
    title: "Cascade",
    description:
      "An efficient model drafts; a judge decides whether to accept or escalate to a stronger model.",
  },
  critique: {
    title: "Critique",
    description:
      "A model drafts, independent critics review in parallel, and the original model revises.",
  },
};
export function demoEvents(pattern: Pattern, escalate = false): AppEvent[] {
  const primary = "Example · primary model";
  const route: Route = {
    pattern,
    primary,
    secondary: pattern === "single" ? null : "Example · review model",
    judge: pattern === "cascade" ? "Example · judge model" : undefined,
    repair: pattern === "cascade" ? "Example · stronger model" : undefined,
    critics:
      pattern === "critique"
        ? [
            { model: "Example · critic A", phaseId: "critic-a" },
            { model: "Example · critic B", phaseId: "critic-b" },
          ]
        : undefined,
    hint: patternCopy[pattern].description,
    phases:
      pattern === "single"
        ? []
        : pattern === "cascade"
          ? [
              { role: "Draft", kind: "primary", conditional: false },
              { role: "Judge", kind: "judge", conditional: false },
              { role: "Repair", kind: "repair", conditional: true },
            ]
          : [
              { role: "Draft", kind: "draft", conditional: false },
              {
                role: "Independent critique A",
                kind: "critic",
                conditional: false,
              },
              {
                role: "Independent critique B",
                kind: "critic",
                conditional: false,
              },
              { role: "Revision", kind: "revision", conditional: false },
            ],
  };
  const events: AppEvent[] = [{ type: "routing" }, { type: "route", route }];
  const phases =
    pattern === "cascade" && !escalate
      ? route.phases.slice(0, 2)
      : route.phases;
  const critics: AppEvent[] = [];
  for (const [index, phase] of phases.entries()) {
    const model =
      phase.kind === "judge"
        ? "Example · judge model"
        : phase.kind === "repair"
          ? "Example · stronger model"
          : phase.kind === "critic"
            ? `Example · critic ${index === 1 ? "A" : "B"}`
            : primary;
    events.push({
      type: "phase",
      id: `${phase.kind}-${index}`,
      kind: phase.kind,
      role: phase.role,
      model,
      status: "running",
    });
    const completion: AppEvent = {
      type: "phase",
      id: `${phase.kind}-${index}`,
      kind: phase.kind,
      role: phase.role,
      model,
      status: "succeeded",
    };
    if (phase.kind === "critic") {
      critics.push(completion);
      if (phases[index + 1]?.kind !== "critic") events.push(...critics);
    } else events.push(completion);
  }
  return [
    ...events,
    {
      type: "complete",
      outcome: "completed",
      model:
        pattern === "cascade" && escalate
          ? "Example · stronger model"
          : primary,
      inputTokens: 0,
      outputTokens: 0,
    },
    { type: "end" },
  ];
}
