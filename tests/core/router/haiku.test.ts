import { describe, expect, it } from "vitest";
import type { Engine } from "../../../src/core/agent/engine";
import { haikuRouter } from "../../../src/core/router";

const INPUT = { diff: "@@ -1 +1 @@\n+¿Me explicas esto, Maca?", persona: "", memoria: "", notePath: "n.md", maxModel: "sonnet" } as const;

function fakeEngine(answer: (args: { prompt: string; schema: { safeParse(v: unknown): { success: boolean } } }) => unknown) {
  const prompts: string[] = [];
  const engine = {
    kind: "claude-code",
    complete: async (args: { prompt: string; schema: { parse(v: unknown): unknown } }) => {
      prompts.push(args.prompt);
      const value = answer(args as never);
      if (value instanceof Error) throw value;
      return args.schema.parse(value);
    },
  } as unknown as Engine;
  return { engine, prompts };
}

describe("haikuRouter", () => {
  it("una salida válida da una decisión con model y el tope va en el prompt", async () => {
    const { engine, prompts } = fakeEngine(() => ({ intervene: true, how: "explicar", model: "opus", confidence: 0.9, reason: "pide explicación" }));
    const decision = await haikuRouter({ engine, system: "portero" }).decide(INPUT);
    expect(decision).toMatchObject({ intervene: true, how: "explicar", model: "opus", confidence: 0.9, reason: "pide explicación" });
    expect(prompts[0]).toContain("sonnet");
    expect(prompts[0]).toContain("¿Me explicas esto, Maca?");
  });

  it("una salida inválida calla con la razón", async () => {
    const { engine } = fakeEngine(() => ({ intervene: true, how: "gritar", model: "sonnet", confidence: 2, reason: "" }));
    const decision = await haikuRouter({ engine, system: "portero" }).decide(INPUT);
    expect(decision).toMatchObject({ intervene: false, how: "callar", route: "review" });
    expect(decision.reason).toContain("haiku:");
  });

  it("un error del motor calla con la razón", async () => {
    const { engine } = fakeEngine(() => new Error("se cayó"));
    const decision = await haikuRouter({ engine, system: "portero" }).decide(INPUT);
    expect(decision).toMatchObject({ intervene: false, how: "callar", reason: "haiku: se cayó" });
  });

  it("si no interviene, how es callar", async () => {
    const { engine } = fakeEngine(() => ({ intervene: false, how: "explicar", model: "sonnet", confidence: 0.4, reason: "texto en curso" }));
    expect((await haikuRouter({ engine, system: "portero" }).decide(INPUT)).how).toBe("callar");
  });
});
