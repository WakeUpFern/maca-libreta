import type { streamText } from "ai";
import type { GenerationParams, ModelRef, ProviderConfig, ThinkingStyle } from "./schemas";

type ProviderOptions = NonNullable<Parameters<typeof streamText>[0]["providerOptions"]>;

export type GenerationSettings = {
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  providerOptions?: ProviderOptions;
};

const ANTHROPIC_DEFAULT_BUDGET = 4096;

export function modelKey(ref: ModelRef): string {
  return `${ref.provider}/${ref.model}`;
}

export function effortFromBudget(budgetTokens: number | undefined): "low" | "medium" | "high" {
  if (budgetTokens === undefined) return "medium";
  if (budgetTokens <= 1024) return "low";
  if (budgetTokens <= 4096) return "medium";
  return "high";
}

function providerOptionsFor(
  provider: ProviderConfig,
  thinking: NonNullable<GenerationParams["thinking"]>,
  style: GenerationParams["thinkingStyle"],
): ProviderOptions | undefined {
  switch (provider.kind) {
    case "openai-compatible": {
      const effective: ThinkingStyle = style ?? provider.thinking;
      if (effective === "reasoning-effort") {
        if (!thinking.enabled) return undefined;
        return { [provider.id]: { reasoningEffort: effortFromBudget(thinking.budgetTokens) } };
      }
      if (effective !== "chat-template") return undefined;
      const options: Record<string, unknown> = { chat_template_kwargs: { enable_thinking: thinking.enabled } };
      if (thinking.enabled && thinking.budgetTokens !== undefined) options.reasoning_budget = thinking.budgetTokens;
      return { [provider.id]: options } as ProviderOptions;
    }
    case "anthropic":
      if (!thinking.enabled) return undefined;
      return {
        anthropic: { thinking: { type: "enabled", budgetTokens: thinking.budgetTokens ?? ANTHROPIC_DEFAULT_BUDGET } },
      };
    case "ollama":
      return undefined;
  }
}

export function generationSettings(provider: ProviderConfig, params: GenerationParams | undefined): GenerationSettings {
  if (!params || provider.kind === "claude-code") return {};
  const settings: GenerationSettings = {};
  if (params.temperature !== undefined) settings.temperature = params.temperature;
  if (params.topP !== undefined) settings.topP = params.topP;
  if (params.maxOutputTokens !== undefined) settings.maxOutputTokens = params.maxOutputTokens;
  const providerOptions = params.thinking ? providerOptionsFor(provider, params.thinking, params.thinkingStyle) : undefined;
  if (providerOptions) settings.providerOptions = providerOptions;
  return settings;
}
