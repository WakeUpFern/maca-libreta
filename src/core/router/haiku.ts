import { z } from "zod";
import type { Engine } from "../agent/engine";
import { log } from "../log";
import { SILENT } from "./http";
import { buildState } from "./questions";
import { BuddyHow, BuddyModel, type DecisionRouter, type RouterDecision, type RouterInput } from "./types";

export const HAIKU_MODEL = "claude-haiku-5-5";

export const HaikuAnswer = z.object({
  intervene: z.boolean(),
  how: BuddyHow,
  model: BuddyModel,
  confidence: z.number().min(0).max(1),
  reason: z.string().min(1).max(300),
});
export type HaikuAnswer = z.infer<typeof HaikuAnswer>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Router del portero: Haiku por Claude Code decide si Maca interviene y con qué modelo. El tope lo aplica el buddy. */
export function haikuRouter(opts: { engine: Engine; system: string }): DecisionRouter {
  async function decide(input: RouterInput, signal?: AbortSignal): Promise<RouterDecision> {
    try {
      const prompt = `Tope de modelo (no lo pases): ${input.maxModel ?? "sonnet"}\n\n${buildState(input)}`;
      const answer = await opts.engine.complete({ system: opts.system, prompt, schema: HaikuAnswer, signal });
      return {
        intervene: answer.intervene,
        how: answer.intervene ? answer.how : "callar",
        model: answer.model,
        confidence: answer.confidence,
        route: "auto",
        reason: answer.reason,
        raw: answer,
      };
    } catch (error) {
      const reason = `haiku: ${errorMessage(error)}`;
      log.error("router falló", { reason });
      return SILENT(reason);
    }
  }

  return { name: "haiku", decide };
}
