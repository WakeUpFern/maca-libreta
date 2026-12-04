import { z } from "zod";

export const BuddyHow = z.enum(["explicar", "cuestionar", "dibujar", "sugerir", "callar"]);
export type BuddyHow = z.infer<typeof BuddyHow>;

export const BuddyModel = z.enum(["haiku", "sonnet", "opus"]);
export type BuddyModel = z.infer<typeof BuddyModel>;

export type RouterInput = { diff: string; persona: string; memoria: string; notePath: string; maxModel?: BuddyModel };

export type RouterDecision = {
  intervene: boolean;
  how: BuddyHow;
  model?: BuddyModel;
  confidence: number;
  route: "auto" | "review";
  reason: string;
  raw?: unknown;
};

export interface DecisionRouter {
  readonly name: string;
  decide(input: RouterInput, signal?: AbortSignal): Promise<RouterDecision>;
}
