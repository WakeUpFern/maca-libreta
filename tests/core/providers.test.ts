import { describe, expect, it } from "vitest";
import { ProviderConfig } from "../../src/core/schemas";
import { ProviderError, providerStatus, resolveModel } from "../../src/core/providers";

const providers = ProviderConfig.array().parse([
  {
    id: "nim",
    kind: "openai-compatible",
    baseURL: "https://integrate.api.nvidia.com/v1",
    apiKeyEnv: "NIM_API_KEY",
  },
  { id: "ollama", kind: "ollama" },
  { id: "claude", kind: "anthropic" },
]);

const KEY = "nvapi-test-key-123456";
const env = { NIM_API_KEY: KEY, ANTHROPIC_API_KEY: "sk-ant-test-key-123456" };

function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("se esperaba un error");
}

describe("resolveModel", () => {
  it("resuelve un proveedor openai-compatible con el modelId pedido", () => {
    const model = resolveModel({ provider: "nim", model: "meta/llama-3.1-70b" }, providers, env);
    expect(model).toMatchObject({ modelId: "meta/llama-3.1-70b" });
  });

  it("resuelve ollama sin key y con el modelId pedido", () => {
    const model = resolveModel({ provider: "ollama", model: "qwen3" }, providers, {});
    expect(model).toMatchObject({ modelId: "qwen3" });
  });

  it("resuelve anthropic con su key", () => {
    const model = resolveModel({ provider: "claude", model: "claude-sonnet-4-5" }, providers, env);
    expect(model).toMatchObject({ modelId: "claude-sonnet-4-5" });
  });

  it("rechaza un proveedor que no existe con unknown_provider", () => {
    const error = errorOf(() => resolveModel({ provider: "nope", model: "x" }, providers, env));
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).code).toBe("unknown_provider");
  });

  it("rechaza una key ausente con missing_api_key", () => {
    const error = errorOf(() =>
      resolveModel({ provider: "nim", model: "x" }, providers, { NIM_API_KEY: "" }),
    );
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).code).toBe("missing_api_key");
  });
});

describe("providerStatus", () => {
  it("indica si cada proveedor tiene su key, sin incluir nunca el valor", () => {
    const status = providerStatus(providers, env);
    expect(status).toEqual([
      { id: "nim", kind: "openai-compatible", configured: true },
      { id: "ollama", kind: "ollama", configured: true },
      { id: "claude", kind: "anthropic", configured: true },
    ]);
    expect(JSON.stringify(status)).not.toContain(KEY);
  });

  it("marca como no configurado un proveedor cuya key falta", () => {
    const status = providerStatus(providers, {});
    expect(status.find((entry) => entry.id === "nim")).toEqual({
      id: "nim",
      kind: "openai-compatible",
      configured: false,
    });
  });
});
