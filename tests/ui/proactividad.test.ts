import { describe, expect, it } from "vitest";
import {
  agregarDecision,
  avisoRouter,
  camposProactividadDe,
  MAX_DECISIONES,
  proactividadDesdeCampos,
  rangoCambiado,
  textoUmbral,
  type DecisionLista,
} from "../../src/app/(ui)/proactividad";
import { AppConfig } from "../../src/core/schemas";

const config = AppConfig.parse({
  version: 1,
  user: { name: "Fer", email: "fer@example.com" },
  defaultModel: { provider: "mock", model: "base" },
  providers: [{ id: "mock", kind: "ollama" }],
});

describe("ajustes de la proactividad", () => {
  it("viene apagada, con Laya y los valores por defecto", () => {
    expect(camposProactividadDe(config)).toEqual({ enabled: false, router: "laya", umbral: 0.6, enfriamiento: "10" });
  });

  it("al guardar el resultado pasa el esquema de la config y conserva el timeout", () => {
    const base = AppConfig.parse({ ...config, router: { kind: "off", threshold: 0.6, timeoutMs: 5000 } });
    const resultado = proactividadDesdeCampos(base, { enabled: true, router: "jev", umbral: 0.8, enfriamiento: "3" });
    expect(resultado).toEqual({
      ok: true,
      buddy: { enabled: true, cooldownMinutes: 3 },
      router: { kind: "jev", threshold: 0.8, timeoutMs: 5000 },
    });
    if (resultado.ok) expect(AppConfig.safeParse({ ...base, buddy: resultado.buddy, router: resultado.router }).success).toBe(true);
  });

  it("apagada y con el router en off, lo deja en off", () => {
    const resultado = proactividadDesdeCampos(config, { enabled: false, router: "laya", umbral: 0.6, enfriamiento: "10" });
    expect(resultado.ok && resultado.router.kind).toBe("off");
  });

  it("rechaza un enfriamiento fuera de rango o vacío y acota el umbral", () => {
    for (const enfriamiento of ["", "-1", "1441", "abc"]) {
      expect(proactividadDesdeCampos(config, { enabled: true, router: "laya", umbral: 0.6, enfriamiento }).ok).toBe(false);
    }
    const acotado = proactividadDesdeCampos(config, { enabled: true, router: "laya", umbral: 1.5, enfriamiento: "0" });
    expect(acotado.ok && acotado.router.threshold).toBe(0.99);
  });

  it("el umbral se dice con palabras llanas", () => {
    expect([0.5, 0.7, 0.95].map(textoUmbral)).toEqual(["Habla más", "Equilibrado", "Habla menos"]);
  });
});

describe("rangoCambiado", () => {
  it("encuentra lo que se escribió en medio", () => {
    expect(rangoCambiado("hola mundo", "hola buen mundo")).toEqual({ from: 5, to: 10 });
  });

  it("sin cambios o solo con borrados no hay nada que subrayar", () => {
    expect(rangoCambiado("igual", "igual")).toBeNull();
    expect(rangoCambiado("hola buen mundo", "hola mundo")).toBeNull();
  });

  it("texto agregado al final", () => {
    expect(rangoCambiado("uno", "uno dos")).toEqual({ from: 3, to: 7 });
  });
});

describe("decisiones recientes", () => {
  const decision = (n: number): DecisionLista => ({
    id: String(n),
    at: new Date(n).toISOString(),
    intervene: false,
    how: "callar",
    confidence: 0,
    reason: `r${n}`,
  });

  it("conserva solo las últimas 20, la más reciente primero", () => {
    let lista: DecisionLista[] = [];
    for (let n = 1; n <= 25; n++) lista = agregarDecision(lista, decision(n));
    expect(lista).toHaveLength(MAX_DECISIONES);
    expect(lista[0]?.id).toBe("25");
    expect(lista.at(-1)?.id).toBe("6");
  });
});

describe("aviso del router", () => {
  it("sin respuesta del router nombra el comando del perfil buddy", () => {
    expect(avisoRouter("laya", { configured: true, reachable: false })).toContain("docker compose --profile buddy up");
    expect(avisoRouter("laya", { configured: false, reachable: null })).toContain("--profile buddy");
  });

  it("sin problema no hay aviso", () => {
    expect(avisoRouter("laya", { configured: true, reachable: true })).toBeNull();
    expect(avisoRouter("jev", { configured: true, reachable: null })).toBeNull();
    expect(avisoRouter("laya", null)).toBeNull();
  });
});
