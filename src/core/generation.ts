import type { streamText } from "ai";
import type { GenerationParams, ModelRef, ProviderConfig } from "./schemas";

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

function providerOptionsFor(provider: ProviderConfig, thinking: NonNullable<GenerationParams["thinking"]>): ProviderOptions | undefined {
  switch (provider.kind) {
    case "openai-compatible": {
      if (provider.thinking !== "chat-template") return undefined;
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
  if (!params) return {};
  const settings: GenerationSettings = {};
  if (params.temperature !== undefined) settings.temperature = params.temperature;
  if (params.topP !== undefined) settings.topP = params.topP;
  if (params.maxOutputTokens !== undefined) settings.maxOutputTokens = params.maxOutputTokens;
  const providerOptions = params.thinking ? providerOptionsFor(provider, params.thinking) : undefined;
  if (providerOptions) settings.providerOptions = providerOptions;
  return settings;
}
