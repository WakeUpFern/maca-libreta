import { afterEach, describe, expect, it, vi } from "vitest";
import { AppConfig } from "../../../src/core/schemas";
import { buildState, jevRouter, layaRouter, routerFromConfig } from "../../../src/core/router";
import type { RouterInput } from "../../../src/core/router";

const envOf = (vars: Record<string, string>) => ({ NODE_ENV: "test", ...vars }) as NodeJS.ProcessEnv;

const input: RouterInput = { diff: "+ Decidí usar SQLite", persona: "Estudiante", memoria: "", notePath: "a.md" };
const KEY = "sk-router-SECRET-12345";

function body(intervenir: Record<string, unknown>, como: Record<string, unknown>) {
  return { answers: { intervenir, como }, usage: { input_tokens: 812 } };
}
function reply(intervenir: Record<string, unknown>, como: Record<string, unknown>): typeof fetch {
  return (async () => new Response(JSON.stringify(body(intervenir, como)), { status: 200 })) as typeof fetch;
}
const noul = { type: "noul", noul: 0.01 };
const probabilities = { explicar: 0.64, cuestionar: 0.1, dibujar: 0.05, sugerir: 0.1, callar: 0.11 };
const comoOk = { type: "choice", choice: "explicar", probabilities, answer_confidence: 0.64 };
const review = { ...comoOk, abstain: false, route: "review" };

afterEach(() => vi.restoreAllMocks());

describe.each([
  ["laya", (f: typeof fetch, extra = {}) => layaRouter({ url: "http://x", fetch: f, ...extra })],
  ["jev", (f: typeof fetch, extra = {}) => jevRouter({ url: "http://x", apiKey: KEY, fetch: f, ...extra })],
])("%s", (name, make) => {
  it("respuesta típica del encoder (sin abstain ni route): interviene con el como elegido", async () => {
    const d = await make(reply(noul, comoOk)).decide(input);
    expect(d).toMatchObject({ intervene: true, how: "explicar", route: "auto", confidence: 0.01 });
    expect(d.reason).toContain(name);
  });

  it("answer_confidence bajo el umbral calla; en el umbral interviene; el umbral es configurable", async () => {
    const low = await make(reply(noul, { ...comoOk, answer_confidence: 0.59 })).decide(input);
    expect(low).toMatchObject({ intervene: false, how: "callar" });
    const edge = await make(reply(noul, { ...comoOk, answer_confidence: 0.6 })).decide(input);
    expect(edge.intervene).toBe(true);
    const custom = await make(reply(noul, comoOk), { threshold: 0.9 }).decide(input);
    expect(custom.intervene).toBe(false);
  });

  it("intervenir alto no basta sin answer_confidence en como", async () => {
    const { answer_confidence: _, ...sin } = comoOk;
    const d = await make(reply({ type: "noul", noul: 0.99 }, sin)).decide(input);
    expect(d.intervene).toBe(false);
  });

  it("abstain en como o en intervenir calla", async () => {
    for (const [i, c] of [
      [noul, { ...comoOk, abstain: true }],
      [{ ...noul, abstain: true }, comoOk],
    ] as const) {
      const d = await make(reply(i, c)).decide(input);
      expect(d).toMatchObject({ intervene: false, how: "callar" });
      expect(d.reason).toContain("abstiene");
    }
  });

  it("route review calla", async () => {
    const d = await make(reply(noul, review)).decide(input);
    expect(d).toMatchObject({ intervene: false, how: "callar", route: "review" });
  });

  it("route auto y prediction_set no estorban", async () => {
    const d = await make(
      reply({ ...noul, route: "auto" }, { ...comoOk, route: "auto", prediction_set: ["explicar"] }),
    ).decide(input);
    expect(d.intervene).toBe(true);
  });

  it("como = callar no interviene, aunque la confianza sea alta", async () => {
    const d = await make(reply(noul, { ...comoOk, choice: "callar", answer_confidence: 0.95 })).decide(input);
    expect(d.intervene).toBe(false);
  });

  it("una opción que no es de las cinco calla", async () => {
    const d = await make(reply(noul, { ...comoOk, choice: "gritar", answer_confidence: 0.95 })).decide(input);
    expect(d).toMatchObject({ intervene: false, how: "callar" });
    expect(d.reason).toContain("gritar");
  });

  it("JSON inválido, esquema inválido y 500 callan", async () => {
    const notJson = (async () => new Response("no es json", { status: 200 })) as typeof fetch;
    const badShape = (async () => new Response(JSON.stringify({ answers: {} }), { status: 200 })) as typeof fetch;
    const err = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    for (const f of [notJson, badShape, err]) {
      expect(await make(f).decide(input)).toMatchObject({ intervene: false, how: "callar" });
    }
  });

  it("tiempo vencido calla", async () => {
    const hang = ((_: unknown, init?: RequestInit) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const d = await make(hang, { timeoutMs: 20 }).decide(input);
    expect(d).toMatchObject({ intervene: false, how: "callar" });
    expect(d.reason).toContain("tiempo vencido");
  });

  it("error de red calla", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect((await make(down).decide(input)).intervene).toBe(false);
  });
});

describe("petición", () => {
  it("hace POST a {url}/v1/systemone con state y questions; sin clave no manda Authorization", async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const spy = (async (url: string, init?: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify(body(noul, comoOk)), { status: 200 });
    }) as unknown as typeof fetch;
    await layaRouter({ url: "http://x:8000/", fetch: spy }).decide(input);
    expect(seen?.url).toBe("http://x:8000/v1/systemone");
    expect(seen?.init?.method).toBe("POST");
    expect(new Headers(seen?.init?.headers).get("authorization")).toBeNull();
    const sent = JSON.parse(String(seen?.init?.body));
    expect(Object.keys(sent).sort()).toEqual(["questions", "state"]);
    expect(sent.questions.intervenir.type).toBe("noul");
    expect(Object.keys(sent.questions.como.criteria).sort()).toEqual(
      ["callar", "cuestionar", "dibujar", "explicar", "sugerir"],
    );
  });
});

describe("secretos", () => {
  it("la key viaja en la cabecera y no aparece en logs ni en la decisión", async () => {
    const lines: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    let auth: string | null = null;
    const leaky = (async (_: unknown, init?: RequestInit) => {
      auth = new Headers(init?.headers).get("authorization");
      throw new Error(`rechazado con ${KEY}`);
    }) as typeof fetch;
    const d = await jevRouter({ url: "http://x", apiKey: KEY, fetch: leaky }).decide(input);
    expect(auth).toBe(`Bearer ${KEY}`);
    expect(d.intervene).toBe(false);
    expect(JSON.stringify(d)).not.toContain(KEY);
    expect(lines.join("")).not.toContain(KEY);
    expect(lines.join("")).toContain("router falló");
  });

  it("raw no contiene la key aunque el servicio la repita", async () => {
    const echoed = { ...body(noul, comoOk), echo: KEY };
    const f = (async () => new Response(JSON.stringify(echoed), { status: 200 })) as typeof fetch;
    const d = await jevRouter({ url: "http://x", apiKey: KEY, fetch: f }).decide(input);
    expect(d.intervene).toBe(true);
    expect(JSON.stringify(d.raw)).not.toContain(KEY);
  });
});

describe("buildState", () => {
  it("recorta a maxChars y conserva el inicio del diff", () => {
    const diff = "INICIO" + "x".repeat(20_000);
    const state = buildState({ ...input, diff });
    expect(state.length).toBeLessThanOrEqual(6000);
    expect(state).toContain("INICIO");
    expect(state).toContain("recortado");
    expect(buildState({ ...input, diff }, 300).length).toBeLessThanOrEqual(300);
  });

  it("un diff corto va completo, con persona y memoria", () => {
    const state = buildState({ ...input, memoria: "le gusta el café" });
    expect(state).toContain("+ Decidí usar SQLite");
    expect(state).toContain("Estudiante");
    expect(state).toContain("le gusta el café");
    expect(state).not.toContain("recortado");
  });
});

describe("config y routerFromConfig", () => {
  const base = {
    version: 1,
    user: { name: "Fer", email: "f@x.com" },
    defaultModel: { provider: "ollama", model: "qwen3" },
    providers: [{ id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" }],
  };
  const cfg = (router?: unknown) => AppConfig.parse(router === undefined ? base : { ...base, router });

  it("sin router en el config queda en haiku con tope sonnet y umbral 0.6", () => {
    expect(cfg().router).toEqual({ kind: "haiku", maxModel: "sonnet", threshold: 0.6 });
  });

  it("kind haiku sin proveedor claude-code se comporta como sin router, con o sin URL de Laya", () => {
    const engineFor = () => {
      throw new Error("no debería pedirse un motor");
    };
    expect(routerFromConfig(cfg(), envOf({ MACA_ROUTER_URL: "http://x" }), engineFor)).toBeNull();
    expect(routerFromConfig(cfg({ kind: "haiku" }), envOf({}), engineFor)).toBeNull();
  });

  it("kind haiku con proveedor claude-code pide el motor de claude-haiku-5-5 y no necesita MACA_ROUTER_URL", () => {
    const conClaude = AppConfig.parse({ ...base, providers: [...base.providers, { id: "claude", kind: "claude-code" }] });
    const pedidos: string[] = [];
    const router = routerFromConfig(conClaude, envOf({}), (provider, model) => {
      pedidos.push(`${provider.id}/${model}`);
      return {} as never;
    });
    expect(router?.name).toBe("haiku");
    expect(pedidos).toEqual(["claude/claude-haiku-5-5"]);
    expect(routerFromConfig(AppConfig.parse({ ...conClaude, router: { kind: "off" } }), envOf({}), () => ({}) as never)).toBeNull();
  });

  it("laya sin URL en el entorno queda sin router", () => {
    expect(routerFromConfig(cfg({ kind: "laya" }), envOf({}))).toBeNull();
  });

  it("rechaza umbrales fuera de 0.5–0.99 y campos de secretos", () => {
    expect(AppConfig.safeParse({ ...base, router: { kind: "laya", threshold: 0.4 } }).success).toBe(false);
    expect(AppConfig.safeParse({ ...base, router: { kind: "laya", threshold: 1 } }).success).toBe(false);
    expect(AppConfig.safeParse({ ...base, router: { kind: "laya", url: "http://x" } }).success).toBe(false);
  });

  it("elige laya o jev según el config y toma URL y key del entorno", () => {
    const env = envOf({ MACA_ROUTER_URL: "http://x", MACA_ROUTER_KEY: KEY });
    expect(routerFromConfig(cfg({ kind: "laya" }), env)?.name).toBe("laya");
    expect(routerFromConfig(cfg({ kind: "jev" }), env)?.name).toBe("jev");
  });

  it("devuelve null si falta la URL, o la key en jev", () => {
    expect(routerFromConfig(cfg({ kind: "laya" }), envOf({}))).toBeNull();
    expect(routerFromConfig(cfg({ kind: "jev" }), envOf({ MACA_ROUTER_URL: "http://x" }))).toBeNull();
  });
});
