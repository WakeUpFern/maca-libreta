import type { AccountInfo, Query, query } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it, vi } from "vitest";
import { claudeCodeStatus, engineEnv } from "../../../src/server/engines/claude-code";

function statusQuery(info: () => Promise<AccountInfo>) {
  const closed = vi.fn();
  const calls = vi.fn();
  const fake = (params: unknown): Query => {
    calls(params);
    return { accountInfo: info, close: closed } as unknown as Query;
  };
  return { query: fake as typeof query, closed, calls };
}

describe("claudeCodeStatus", () => {
  it("tokenSource distinto de none es disponible y la sesión se cierra", async () => {
    const fake = statusQuery(async () => ({ email: "x@y.z", organization: "o", subscriptionType: "max", apiProvider: "firstParty" }));
    expect(await claudeCodeStatus({ query: fake.query })).toEqual({ available: true });
    expect(fake.closed).toHaveBeenCalledOnce();
  });

  it("tokenSource none no está disponible", async () => {
    const fake = statusQuery(async () => ({ tokenSource: "none", apiProvider: "firstParty" }));
    expect(await claudeCodeStatus({ query: fake.query })).toEqual({ available: false });
  });

  it("solo con API key (tokenSource none, apiKeySource ANTHROPIC_API_KEY) está disponible", async () => {
    const fake = statusQuery(async () => ({ tokenSource: "none", apiKeySource: "ANTHROPIC_API_KEY", apiProvider: "firstParty" }) as AccountInfo);
    expect(await claudeCodeStatus({ query: fake.query })).toEqual({ available: true });
  });

  it("sin sesión ni key (tokenSource y apiKeySource none) no está disponible", async () => {
    const fake = statusQuery(async () => ({ tokenSource: "none", apiKeySource: "none", apiProvider: "firstParty" }) as AccountInfo);
    expect(await claudeCodeStatus({ query: fake.query })).toEqual({ available: false });
  });

  it("el sondeo usa strictMcpConfig y un env sin la key vacía", async () => {
    const fake = statusQuery(async () => ({ apiProvider: "firstParty" }));
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    try {
      await claudeCodeStatus({ query: fake.query });
    } finally {
      vi.unstubAllEnvs();
    }
    const { options } = fake.calls.mock.calls[0]?.[0] as { options: { strictMcpConfig: boolean; env: Record<string, string> } };
    expect(options.strictMcpConfig).toBe(true);
    expect("ANTHROPIC_API_KEY" in options.env).toBe(false);
  });

  it("una excepción (binario ausente) es no disponible y no se propaga", async () => {
    const fake = statusQuery(async () => {
      throw new ReferenceError("claude no encontrado");
    });
    expect(await claudeCodeStatus({ query: fake.query })).toEqual({ available: false });
  });

  it("guarda el resultado 60 s y vuelve a preguntar después", async () => {
    let at = 1_000;
    const fake = statusQuery(async () => ({ apiProvider: "firstParty" }));
    const deps = { query: fake.query, now: () => at };
    await claudeCodeStatus(deps);
    at += 59_000;
    await claudeCodeStatus(deps);
    expect(fake.calls).toHaveBeenCalledTimes(1);
    at += 1_000;
    await claudeCodeStatus(deps);
    expect(fake.calls).toHaveBeenCalledTimes(2);
  });

  it("el resultado solo tiene la llave available", async () => {
    const fake = statusQuery(async () => ({ email: "secreto@x.y", organization: "org", subscriptionType: "pro" }));
    const status = await claudeCodeStatus({ query: fake.query });
    expect(Object.keys(status)).toEqual(["available"]);
  });
});

describe("engineEnv", () => {
  it("quita ANTHROPIC_API_KEY vacía o de espacios", () => {
    expect("ANTHROPIC_API_KEY" in engineEnv({ ANTHROPIC_API_KEY: "", PATH: "/bin" })).toBe(false);
    expect("ANTHROPIC_API_KEY" in engineEnv({ ANTHROPIC_API_KEY: "  " })).toBe(false);
    expect(engineEnv({ ANTHROPIC_API_KEY: "", PATH: "/bin" }).PATH).toBe("/bin");
  });

  it("conserva ANTHROPIC_API_KEY con valor", () => {
    expect(engineEnv({ ANTHROPIC_API_KEY: "sk-x" }).ANTHROPIC_API_KEY).toBe("sk-x");
  });
});
