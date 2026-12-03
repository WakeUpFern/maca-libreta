import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProviderConfig } from "../../src/core/schemas";
import { defaultProviders, findInPath, ProviderError, providerStatus, resolveModel } from "../../src/core/providers";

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

  it("devuelve configured false para claude-code, aunque haya variables de entorno", () => {
    const withClaude = ProviderConfig.array().parse([{ id: "claude", kind: "claude-code" }]);
    expect(providerStatus(withClaude, env)).toEqual([{ id: "claude", kind: "claude-code", configured: false }]);
  });
});

describe("resolveModel con claude-code", () => {
  it("rechaza claude-code con engine_kind, porque no es un modelo del AI SDK", () => {
    const withClaude = ProviderConfig.array().parse([{ id: "claude", kind: "claude-code" }]);
    const error = errorOf(() => resolveModel({ provider: "claude", model: "claude-sonnet-5-5" }, withClaude, env));
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).code).toBe("engine_kind");
    expect((error as ProviderError).message).toBe("claude-code no es un modelo del AI SDK");
  });
});

describe("defaultProviders", () => {
  it("con claude en el PATH crea claude-code y ollama, con Sonnet por defecto", () => {
    const { providers: list, defaultModel } = defaultProviders(true);
    expect(list).toEqual([
      {
        id: "claude",
        kind: "claude-code",
        models: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
        effort: "medium",
        sessionIdleMinutes: 15,
        maxSessions: 3,
      },
      { id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" },
    ]);
    expect(defaultModel).toEqual({ provider: "claude", model: "claude-sonnet-5-5" });
  });

  it("sin claude en el PATH deja solo ollama con qwen3, como hoy", () => {
    const { providers: list, defaultModel } = defaultProviders(false);
    expect(list).toEqual([{ id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" }]);
    expect(defaultModel).toEqual({ provider: "ollama", model: "qwen3" });
  });

  it("los proveedores por defecto validan con el esquema de config", () => {
    for (const hasClaude of [true, false]) {
      expect(ProviderConfig.array().safeParse(defaultProviders(hasClaude).providers).success).toBe(true);
    }
  });
});

describe("findInPath", () => {
  let dir: string;
  let withoutExec: string;
  let withExec: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "maca-path-"));
    withoutExec = join(dir, "sin-permiso");
    withExec = join(dir, "con-permiso");
    await mkdir(withoutExec);
    await mkdir(withExec);
    await writeFile(join(withoutExec, "claude"), "#!/bin/sh\n");
    await chmod(join(withoutExec, "claude"), 0o644);
    await writeFile(join(withExec, "claude"), "#!/bin/sh\n");
    await chmod(join(withExec, "claude"), 0o755);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("encuentra el ejecutable y salta el archivo sin permiso de ejecución", () => {
    expect(findInPath("claude", [withoutExec, withExec].join(delimiter))).toBe(join(withExec, "claude"));
    expect(findInPath("claude", withoutExec)).toBeNull();
  });

  it("con pathEnv indefinido devuelve null", () => {
    expect(findInPath("claude", undefined)).toBeNull();
  });
});
