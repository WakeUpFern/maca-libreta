import { describe, expect, it } from "vitest";
import { effortFromBudget, generationSettings, modelKey } from "../../src/core/generation";
import { ProviderConfig as ProviderConfigSchema, type ProviderConfig } from "../../src/core/schemas";

const nim: ProviderConfig = { id: "nim", kind: "openai-compatible", baseURL: "https://x.test/v1", apiKeyEnv: "NIM_API_KEY", thinking: "chat-template", models: [] };
const plain: ProviderConfig = { ...nim, id: "ds", thinking: "none" };
const ollama: ProviderConfig = { id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" };
const anthropic: ProviderConfig = { id: "anthropic", kind: "anthropic", apiKeyEnv: "ANTHROPIC_API_KEY", models: [] };

describe("modelKey", () => {
  it("une proveedor y modelo", () => {
    expect(modelKey({ provider: "nim", model: "nvidia/nemotron-3.5-lightning-30b-a3b" })).toBe("nim/nvidia/nemotron-3.5-lightning-30b-a3b");
  });
});

describe("generationSettings", () => {
  it("params undefined -> {}", () => {
    for (const p of [nim, plain, ollama, anthropic]) expect(generationSettings(p, undefined)).toEqual({});
  });

  it("claude-code devuelve {} aunque haya parámetros, porque el razonamiento va por effort", () => {
    const claude = ProviderConfigSchema.parse({ id: "claude", kind: "claude-code" });
    expect(generationSettings(claude, { temperature: 0.3, topP: 0.9, maxOutputTokens: 2000 })).toEqual({});
    expect(generationSettings(claude, { thinking: { enabled: true, budgetTokens: 4096 } })).toEqual({});
  });

  it("temperatura, topP y maxOutputTokens pasan tal cual en los tres kind", () => {
    const params = { temperature: 0.3, topP: 0.9, maxOutputTokens: 2000 };
    for (const p of [nim, ollama, anthropic]) expect(generationSettings(p, params)).toEqual(params);
  });

  it("chat-template con presupuesto", () => {
    expect(generationSettings(nim, { thinking: { enabled: true, budgetTokens: 16384 } })).toEqual({
      providerOptions: { nim: { chat_template_kwargs: { enable_thinking: true }, reasoning_budget: 16384 } },
    });
  });

  it("chat-template sin presupuesto", () => {
    expect(generationSettings(nim, { thinking: { enabled: true } })).toEqual({
      providerOptions: { nim: { chat_template_kwargs: { enable_thinking: true } } },
    });
  });

  it("chat-template apagado", () => {
    expect(generationSettings(nim, { thinking: { enabled: false } })).toEqual({
      providerOptions: { nim: { chat_template_kwargs: { enable_thinking: false } } },
    });
  });

  it("thinking none y ollama no mandan providerOptions", () => {
    for (const p of [plain, ollama]) {
      expect(generationSettings(p, { thinking: { enabled: true, budgetTokens: 1024 } })).toEqual({});
    }
  });

  it("anthropic con y sin presupuesto", () => {
    expect(generationSettings(anthropic, { thinking: { enabled: true, budgetTokens: 2000 } })).toEqual({
      providerOptions: { anthropic: { thinking: { type: "enabled", budgetTokens: 2000 } } },
    });
    expect(generationSettings(anthropic, { thinking: { enabled: true } })).toEqual({
      providerOptions: { anthropic: { thinking: { type: "enabled", budgetTokens: 4096 } } },
    });
  });

  it("anthropic apagado no manda providerOptions", () => {
    expect(generationSettings(anthropic, { thinking: { enabled: false } })).toEqual({});
  });
});

describe("reasoning-effort", () => {
  const kimi: ProviderConfig = { ...nim, id: "kimi", thinking: "reasoning-effort" };
  const efecto = (budgetTokens: number | undefined) =>
    generationSettings(kimi, { thinking: budgetTokens === undefined ? { enabled: true } : { enabled: true, budgetTokens } });

  it("traduce el presupuesto a low, medium o high en los bordes", () => {
    const esperado = (reasoningEffort: string) => ({ providerOptions: { kimi: { reasoningEffort } } });
    expect(efecto(1024)).toEqual(esperado("low"));
    expect(efecto(1025)).toEqual(esperado("medium"));
    expect(efecto(4096)).toEqual(esperado("medium"));
    expect(efecto(4097)).toEqual(esperado("high"));
  });

  it("sin presupuesto usa medium", () => {
    expect(efecto(undefined)).toEqual({ providerOptions: { kimi: { reasoningEffort: "medium" } } });
    expect(effortFromBudget(undefined)).toBe("medium");
  });

  it("apagado no manda providerOptions", () => {
    expect(generationSettings(kimi, { thinking: { enabled: false } })).toEqual({});
  });

  it("thinkingStyle sobrescribe el estilo del proveedor", () => {
    expect(generationSettings(nim, { thinking: { enabled: true, budgetTokens: 1024 }, thinkingStyle: "reasoning-effort" })).toEqual({
      providerOptions: { nim: { reasoningEffort: "low" } },
    });
    expect(generationSettings(kimi, { thinking: { enabled: true }, thinkingStyle: "chat-template" })).toEqual({
      providerOptions: { kimi: { chat_template_kwargs: { enable_thinking: true } } },
    });
    expect(generationSettings(nim, { thinking: { enabled: true }, thinkingStyle: "none" })).toEqual({});
  });

  it("thinkingStyle se ignora en ollama y anthropic", () => {
    expect(generationSettings(ollama, { thinking: { enabled: true, budgetTokens: 1024 }, thinkingStyle: "reasoning-effort" })).toEqual({});
    expect(generationSettings(anthropic, { thinking: { enabled: false }, thinkingStyle: "reasoning-effort" })).toEqual({});
  });
});
