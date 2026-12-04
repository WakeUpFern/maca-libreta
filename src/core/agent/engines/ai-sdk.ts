import {
  APICallError,
  generateText,
  isStepCount,
  type LanguageModel,
  type LanguageModelUsage,
  Output,
  RetryError,
  streamText,
} from "ai";
import { generationSettings } from "../../generation";
import type { RateWaitSink } from "../../rate-limit";
import type { GenerationParams, ProviderConfig, Usage } from "../../schemas";
import { type Engine, EngineError, type EngineSpent, type EngineTurnResult } from "../engine";
import { toAiSdkTools, withoutContent } from "../tools";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function apiCallErrorOf(error: unknown): APICallError | null {
  if (APICallError.isInstance(error)) return error;
  if (RetryError.isInstance(error) && APICallError.isInstance(error.lastError)) return error.lastError;
  return null;
}

function engineErrorOf(error: APICallError, provider: ProviderConfig | undefined, partial?: EngineSpent): EngineError {
  const name = provider?.id ?? "El proveedor";
  if (error.statusCode === 429) {
    const nvidia =
      provider !== undefined &&
      provider.kind !== "anthropic" &&
      provider.kind !== "claude-code" &&
      /(^|\.)nvidia\.com$/i.test(new URL(provider.baseURL).hostname);
    const hint = nvidia ? " Las cuentas gratis de NVIDIA NIM permiten 40 por minuto." : "";
    return new EngineError("rate_limited", `${name} limitó las peticiones (429). Espera un minuto y vuelve a intentar.${hint}`, partial);
  }
  const short = Array.from(error.message.replace(/\s+/g, " ").trim()).slice(0, 200).join("");
  return new EngineError("provider_error", `${name} respondió ${error.statusCode ?? "con un error"}: ${short}`, partial);
}

/** Un APICallError pasa a EngineError; cualquier otro fallo se relanza tal cual. */
function translated(error: unknown, provider: ProviderConfig | undefined): unknown {
  const api = apiCallErrorOf(error);
  return api ? engineErrorOf(api, provider) : error;
}

function addTokens(total: number | null, more: number | undefined): number | null {
  if (more === undefined) return total;
  return (total ?? 0) + more;
}

function accumulate(total: Usage, step: LanguageModelUsage): void {
  total.inputTokens = addTokens(total.inputTokens, step.inputTokens);
  total.outputTokens = addTokens(total.outputTokens, step.outputTokens);
  total.totalTokens = addTokens(total.totalTokens, step.totalTokens);
}

/**
 * Motor sobre el AI SDK (§12.7.2): `streamText` con las herramientas del turno y el manejo de 429 de §6.
 * `waits` recibe las esperas del `fetch` del proveedor; solo se emiten como rate.wait durante `runTurn`.
 */
export function aiSdkEngine(args: {
  model: LanguageModel;
  provider: ProviderConfig | undefined;
  generation: GenerationParams | undefined;
  waits?: RateWaitSink;
}): Engine {
  const { model, provider, waits } = args;
  const generation = provider ? generationSettings(provider, args.generation) : {};
  return {
    kind: provider?.kind ?? "openai-compatible",

    async runTurn(turn) {
      const { turnId, emit, signal } = turn;
      const usage: Usage = { inputTokens: null, outputTokens: null, totalTokens: null };
      let steps = 0;
      let rateRetries = 0;
      const finish = (status: EngineTurnResult["status"]): EngineTurnResult => ({ status, usage, requests: steps + rateRetries });
      const spent = (): EngineSpent | undefined => (steps + rateRetries > 0 ? { usage, requests: steps + rateRetries } : undefined);
      if (waits) {
        waits.listener = (ms) => {
          rateRetries++;
          emit({ type: "rate.wait", turnId, seconds: Math.ceil(ms / 1000) });
        };
      }
      try {
        const result = streamText({
          ...generation,
          model,
          instructions: turn.system,
          prompt: turn.prompt,
          tools: toAiSdkTools(turn.tools),
          stopWhen: isStepCount(turn.maxSteps),
          toolCallConcurrency: 1,
          abortSignal: signal,
          maxRetries: 0,
        });
        const invalidCalls = new Set<string>();
        for await (const part of result.stream) {
          switch (part.type) {
            case "text-delta":
              emit({ type: "text.delta", turnId, text: part.text });
              break;
            case "reasoning-delta":
              emit({ type: "reasoning.delta", turnId, text: part.text });
              break;
            case "tool-call":
              if (part.invalid) {
                invalidCalls.add(part.toolCallId);
                emit({ type: "tool.call", turnId, callId: part.toolCallId, name: part.toolName, input: withoutContent(part.input) });
              }
              break;
            case "tool-error":
              if (invalidCalls.has(part.toolCallId)) {
                emit({ type: "tool.result", turnId, callId: part.toolCallId, name: part.toolName, ok: false, error: errorMessage(part.error) });
              }
              break;
            case "finish-step":
              steps++;
              accumulate(usage, part.usage);
              break;
            case "error":
              throw part.error;
          }
        }
      } catch (error) {
        if (signal?.aborted) return finish("aborted");
        const api = apiCallErrorOf(error);
        throw api ? engineErrorOf(api, provider, spent()) : new EngineError("model_error", errorMessage(error), spent());
      } finally {
        if (waits) waits.listener = undefined;
      }
      return finish(signal?.aborted ? "aborted" : "ok");
    },

    async complete({ system, prompt, schema, signal }) {
      try {
        const { output } = await generateText({
          model,
          output: Output.object({ schema }),
          instructions: system,
          prompt,
          abortSignal: signal,
          maxRetries: 0,
        });
        return schema.parse(output);
      } catch (error) {
        throw translated(error, provider);
      }
    },

    async close() {},
  };
}
