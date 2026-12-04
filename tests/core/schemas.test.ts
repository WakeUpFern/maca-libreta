import { describe, expect, it } from "vitest";
import {
  AppConfig,
  Comment,
  NoteSettings,
  ProviderConfig,
  TurnRequest,
  toolSchemas,
} from "../../src/core/schemas";

const NOW = "2026-12-01T10:00:00Z";
const LATER = "2026-12-01T10:05:00Z";

const providers = [
  {
    id: "nim",
    kind: "openai-compatible",
    baseURL: "https://integrate.api.nvidia.com/v1",
    apiKeyEnv: "NIM_API_KEY",
  },
  { id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" },
];

function appConfig(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    user: { name: "Fernando", email: "fernando@ejemplo.com" },
    defaultModel: { provider: "ollama", model: "qwen3" },
    providers,
    ...overrides,
  };
}

describe("Comment", () => {
  it("valida el ejemplo JSON de docs/descripcion.md con un id ULID válido", () => {
    const example = {
      id: "c_01HZX4Q8V2N6R3T9Y0WABCDEFG",
      anchor: {
        exact: "texto comentado",
        prefix: "32 caracteres antes",
        suffix: "32 caracteres después",
      },
      author: "claude-sonnet",
      kind: "question",
      status: "open",
      thread: [{ author: "user", body: "¿Por qué?", at: NOW }],
      createdAt: NOW,
    };
    expect(Comment.safeParse(example).success).toBe(true);
  });

  it("rechaza un id que no es ULID", () => {
    const comment = {
      id: "c_01",
      anchor: { exact: "x", prefix: "", suffix: "" },
      author: "user",
      kind: "question",
      status: "open",
      thread: [{ author: "user", body: "hola", at: NOW }],
      createdAt: NOW,
    };
    expect(Comment.safeParse(comment).success).toBe(false);
  });

  it("acepta resolvedAt con una fecha posterior", () => {
    const comment = {
      id: "c_01HZX4Q8V2N6R3T9Y0WABCDEFG",
      anchor: { exact: "x", prefix: "", suffix: "" },
      author: "user",
      kind: "explanation",
      status: "resolved",
      thread: [{ author: "user", body: "hola", at: NOW }],
      createdAt: NOW,
      resolvedAt: LATER,
    };
    expect(Comment.parse(comment).resolvedAt).toBe(LATER);
  });
});

describe("AppConfig", () => {
  it("valida un proveedor openai-compatible y uno ollama", () => {
    expect(AppConfig.safeParse(appConfig()).success).toBe(true);
  });

  it("rechaza una llave extra como apiKey", () => {
    expect(AppConfig.safeParse(appConfig({ apiKey: "sk-123" })).success).toBe(false);
  });

  it("rechaza ids de proveedor repetidos", () => {
    const repeated = appConfig({
      providers: [providers[0], { ...providers[0] }],
      defaultModel: { provider: "nim", model: "m" },
    });
    expect(AppConfig.safeParse(repeated).success).toBe(false);
  });

  it("rechaza un defaultModel.provider que no existe entre los proveedores", () => {
    const missing = appConfig({ defaultModel: { provider: "deepseek", model: "m" } });
    expect(AppConfig.safeParse(missing).success).toBe(false);
  });

  it("aplica los defaults de autosave y pasos del agente", () => {
    const parsed = AppConfig.parse(appConfig());
    expect(parsed.autosaveCommitSeconds).toBe(30);
    expect(parsed.maxAgentSteps).toBe(8);
  });

  it("un config sin memory activa la memoria con la persona en git (§12.6)", () => {
    const parsed = AppConfig.parse(appConfig());
    expect(parsed.memory).toEqual({ enabled: true, personaInGit: true });
    const custom = AppConfig.parse(appConfig({ memory: { enabled: false, model: { provider: "ollama", model: "qwen3" }, personaInGit: false } }));
    expect(custom.memory).toEqual({ enabled: false, model: { provider: "ollama", model: "qwen3" }, personaInGit: false });
    expect(AppConfig.safeParse(appConfig({ memory: { enabled: true, apiKey: "x" } })).success).toBe(false);
  });

  it("un config viejo sin thinking ni generation parsea con defaults", () => {
    const parsed = AppConfig.parse(appConfig());
    expect(parsed.generation).toEqual({});
    const nim = parsed.providers[0];
    expect(nim?.kind === "openai-compatible" && nim.thinking).toBe("none");
  });

  const gen = (params: Record<string, unknown>) => AppConfig.safeParse(appConfig({ generation: { "ollama/qwen3": params } }));

  it("acepta parámetros de generación válidos", () => {
    expect(gen({ temperature: 0.5, maxOutputTokens: 4096, thinking: { enabled: true, budgetTokens: 2048 } }).success).toBe(true);
  });

  it("rechaza budgetTokens mayor que maxOutputTokens", () => {
    const result = gen({ maxOutputTokens: 1024, thinking: { enabled: true, budgetTokens: 2048 } });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["generation", "ollama/qwen3", "thinking", "budgetTokens"]);
  });

  it("rechaza budgetTokens con enabled false", () => {
    expect(gen({ thinking: { enabled: false, budgetTokens: 1024 } }).success).toBe(false);
  });

  it("rechaza una llave extra dentro de GenerationParams", () => {
    expect(gen({ temperature: 1, seed: 3 }).success).toBe(false);
  });
});

describe("ProviderConfig", () => {
  it("rechaza apiKeyEnv con el valor de la llave en lugar del nombre de la variable", () => {
    const result = ProviderConfig.safeParse({
      id: "nim",
      kind: "openai-compatible",
      baseURL: "https://integrate.api.nvidia.com/v1",
      apiKeyEnv: "sk-123",
    });
    expect(result.success).toBe(false);
  });

  it("usa ANTHROPIC_API_KEY por defecto en el proveedor anthropic", () => {
    const parsed = ProviderConfig.parse({ id: "claude", kind: "anthropic" });
    expect(parsed.kind === "anthropic" && parsed.apiKeyEnv).toBe("ANTHROPIC_API_KEY");
  });

  it("valida claude-code con sus defaults", () => {
    const parsed = ProviderConfig.parse({ id: "claude", kind: "claude-code" });
    expect(parsed).toEqual({
      id: "claude",
      kind: "claude-code",
      models: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
      effort: "medium",
      sessionIdleMinutes: 15,
      maxSessions: 3,
    });
  });

  it("lee una config existente con solo ollama igual que antes", () => {
    const parsed = AppConfig.parse(appConfig({ providers: [{ id: "ollama", kind: "ollama" }] }));
    expect(parsed.providers).toEqual([{ id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" }]);
    expect(parsed.defaultModel).toEqual({ provider: "ollama", model: "qwen3" });
  });

  it("rechaza llaves extra en claude-code, por ejemplo apiKey", () => {
    const result = ProviderConfig.safeParse({ id: "claude", kind: "claude-code", apiKey: "sk-ant-123" });
    expect(result.success).toBe(false);
  });
});

describe("NoteSettings", () => {
  it("aplica el default de instrucciones vacías", () => {
    const parsed = NoteSettings.parse({ version: 1 });
    expect(parsed.instructions).toBe("");
    expect(parsed.model).toBeUndefined();
  });

  it("ignora el campo mode de un settings.json viejo", () => {
    const parsed = NoteSettings.parse({ version: 1, mode: "comment", instructions: "x" });
    expect(parsed).toEqual({ version: 1, instructions: "x" });
  });
});

describe("TurnRequest", () => {
  const path = "ideas/app.md";
  const selection = { text: "algo", range: { from: 0, to: 4 } };

  it.each([
    { action: "think", path },
    { action: "think", path, selection },
    { action: "think", path, selection, hint: "dibujar" },
    { action: "ask", path, selection, message: "¿qué?" },
    { action: "ask", path, message: "hola" },
  ])("acepta la acción $action", (request) => {
    expect(TurnRequest.safeParse(request).success).toBe(true);
  });

  it("rechaza una pista de think desconocida", () => {
    expect(TurnRequest.safeParse({ action: "think", path, hint: "resumir" }).success).toBe(false);
  });

  it("rechaza ask sin message", () => {
    expect(TurnRequest.safeParse({ action: "ask", path }).success).toBe(false);
  });

  it.each(["review", "explain", "challenge", "deepen", "draw", "chat"])("rechaza la acción borrada %s", (action) => {
    expect(TurnRequest.safeParse({ action, path, selection, message: "hola" }).success).toBe(false);
  });

  it("rechaza una acción desconocida", () => {
    expect(TurnRequest.safeParse({ action: "apply", path }).success).toBe(false);
  });

  it("rechaza una ruta de nota inválida", () => {
    expect(TurnRequest.safeParse({ action: "think", path: "../x.md" }).success).toBe(false);
  });
});

describe("toolSchemas", () => {
  it("expone las siete herramientas de edición y de comentario de §7.2", () => {
    expect(Object.keys(toolSchemas).sort()).toEqual(
      ["canvas", "comment", "delete", "insert_after", "insert_before", "read_note", "reply_comment", "replace"].sort(),
    );
  });

  it("comment rechaza un kind desconocido", () => {
    const result = toolSchemas.comment.safeParse({
      quote: "x",
      kind: "praise",
      body: "bien",
    });
    expect(result.success).toBe(false);
  });

  it("reply_comment exige un commentId con formato c_ + ULID", () => {
    expect(
      toolSchemas.reply_comment.safeParse({ commentId: "c_01", body: "respuesta" }).success,
    ).toBe(false);
  });

  it("models vale [] por defecto y thinking acepta reasoning-effort", () => {
    const viejo = AppConfig.parse(appConfig());
    const nim = viejo.providers[0];
    expect(nim?.kind === "openai-compatible" && nim.models).toEqual([]);
    const nuevo = AppConfig.parse(
      appConfig({
        providers: [
          { id: "nim", kind: "openai-compatible", baseURL: "https://x.test/v1", apiKeyEnv: "NIM_API_KEY", thinking: "reasoning-effort", models: ["a/b"] },
          { id: "anthropic", kind: "anthropic" },
        ],
        defaultModel: { provider: "nim", model: "a/b" },
      }),
    );
    const [uno, dos] = nuevo.providers;
    expect(uno?.kind === "openai-compatible" && [uno.thinking, uno.models]).toEqual(["reasoning-effort", ["a/b"]]);
    expect(dos?.kind === "anthropic" && dos.models).toEqual([]);
  });

  const gen = (params: Record<string, unknown>) => AppConfig.safeParse(appConfig({ generation: { "ollama/qwen3": params } }));

  it("thinkingStyle acepta none, chat-template y reasoning-effort, y rechaza otros valores", () => {
    expect(gen({ thinkingStyle: "reasoning-effort" }).success).toBe(true);
    expect(gen({ thinkingStyle: "chat-template" }).success).toBe(true);
    expect(gen({ thinkingStyle: "none" }).success).toBe(true);
    expect(gen({ thinkingStyle: "otro" }).success).toBe(false);
  });
});
