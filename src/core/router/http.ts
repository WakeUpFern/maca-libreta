import { z } from "zod";
import { log, redact } from "../log";
import { BuddyHow, type DecisionRouter, type RouterDecision, type RouterInput } from "./types";
import { buddyQuestions, buildState } from "./questions";

export const DEFAULT_TIMEOUT_MS = 3000;
export const DEFAULT_THRESHOLD = 0.6;

export const SILENT = (reason: string): RouterDecision => ({
  intervene: false,
  how: "callar",
  confidence: 0,
  route: "review",
  reason,
});

const Criteria = z.record(z.string(), z.string());
const Question = z.discriminatedUnion("type", [
  z.object({ type: z.literal("noul"), instructions: z.string() }),
  z.object({ type: z.literal("choice"), instructions: z.string(), criteria: Criteria }),
]);
export const RouterRequest = z.object({
  state: z.string().max(50_000),
  questions: z.record(z.string(), Question),
  model: z.string().optional(),
  min_confidence: z.number().min(0).max(1).optional(),
});

const Route = z.enum(["auto", "review"]);
const Extras = {
  answer_confidence: z.number().optional(),
  confidence: z.number().optional(),
  abstain: z.boolean().optional(),
  route: Route.optional(),
  prediction_set: z.array(z.string()).optional(),
};
const NoulAnswer = z.object({ type: z.literal("noul"), noul: z.number().min(0).max(1), ...Extras });
const ChoiceAnswer = z.object({
  type: z.literal("choice"),
  choice: z.string(),
  probabilities: z.record(z.string(), z.number()),
  ...Extras,
});

/** Respuesta de `/v1/systemone` (spike 035 §6): laya-serve, el motor nuevo y Jev difieren solo en los campos opcionales. */
export const RouterResponse = z
  .object({
    answers: z.object({ intervenir: NoulAnswer, como: ChoiceAnswer }),
    usage: z.object({ input_tokens: z.number() }).passthrough().optional(),
  })
  .passthrough();

export type HttpRouterOptions = {
  name: string;
  url: string;
  apiKey?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  threshold?: number;
};

export function httpRouter(opts: HttpRouterOptions): DecisionRouter {
  const doFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const endpoint = `${opts.url.replace(/\/+$/, "")}/v1/systemone`;
  const secrets = opts.apiKey ? { ROUTER_API_KEY: opts.apiKey } : {};

  async function decide(input: RouterInput, signal?: AbortSignal): Promise<RouterDecision> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (opts.apiKey) headers.authorization = `Bearer ${opts.apiKey}`;
      const request = RouterRequest.parse({ state: buildState(input), questions: buddyQuestions() });
      const response = await doFetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: combined,
      });
      if (!response.ok) return SILENT(`${opts.name}: respuesta HTTP ${response.status}`);
      const body: unknown = await response.json();
      const parsed = RouterResponse.safeParse(body);
      if (!parsed.success) return SILENT(`${opts.name}: respuesta inválida`);
      const { intervenir, como } = parsed.data.answers;
      const raw: unknown = JSON.parse(redact(JSON.stringify(body), secrets));
      const route = intervenir.route === "review" || como.route === "review" ? "review" : "auto";
      const choice = BuddyHow.safeParse(como.choice);
      const how = choice.success ? choice.data : "callar";
      const base = { how, confidence: intervenir.noul, route, raw } as const;
      const quiet = (reason: string): RouterDecision => ({ ...base, intervene: false, how: "callar", reason });
      if (!choice.success) return quiet(`${opts.name}: opción desconocida «${como.choice}»`);
      if (intervenir.abstain || como.abstain) return quiet(`${opts.name}: se abstiene`);
      if (route === "review") return quiet(`${opts.name}: ruta review`);
      if (how === "callar") return quiet(`${opts.name}: elige callar`);
      const answerConfidence = como.answer_confidence;
      if (answerConfidence === undefined) return quiet(`${opts.name}: sin answer_confidence en «como»`);
      if (answerConfidence < threshold) {
        return quiet(`${opts.name}: answer_confidence ${answerConfidence} bajo el umbral ${threshold}`);
      }
      return { ...base, intervene: true, reason: `${opts.name}: intervenir (${how}, ${answerConfidence})` };
    } catch (error) {
      const message = timeout.aborted
        ? `tiempo vencido (${timeoutMs} ms)`
        : error instanceof Error
          ? error.message
          : String(error);
      const reason = redact(`${opts.name}: ${message}`, secrets);
      log.error("router falló", { reason });
      return SILENT(reason);
    }
  }

  return { name: opts.name, decide };
}
