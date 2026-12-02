import { z } from "zod";

export const BuddyHow = z.enum(["explicar", "cuestionar", "dibujar", "sugerir", "callar"]);
export type BuddyHow = z.infer<typeof BuddyHow>;

export type RouterInput = { diff: string; persona: string; memoria: string; notePath: string };

export type RouterDecision = {
  intervene: boolean;
  how: BuddyHow;
  confidence: number;
  route: "auto" | "review";
  reason: string;
  raw?: unknown;
};

export interface DecisionRouter {
  readonly name: string;
  decide(input: RouterInput, signal?: AbortSignal): Promise<RouterDecision>;
}
