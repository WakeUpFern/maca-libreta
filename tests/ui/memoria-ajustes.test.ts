import { describe, expect, it } from "vitest";
import { camposMemoriaDe, memoriaDesdeCampos } from "../../src/app/(ui)/memoria-ajustes";
import { AppConfig } from "../../src/core/schemas";

const config = AppConfig.parse({
  version: 1,
  user: { name: "Fer", email: "fer@example.com" },
  defaultModel: { provider: "mock", model: "base" },
  providers: [{ id: "mock", kind: "ollama" }],
});

describe("ajustes de memoria", () => {
  it("sin modelo propio, el formulario propone el modelo por defecto", () => {
    expect(camposMemoriaDe(config)).toEqual({ enabled: true, personaInGit: true, proveedor: "mock", modelo: "base" });
  });

  it("usa el modelo propio de la memoria si existe", () => {
    const propia = AppConfig.parse({ ...config, memory: { model: { provider: "mock", model: "chico" }, personaInGit: false } });
    expect(camposMemoriaDe(propia)).toEqual({ enabled: true, personaInGit: false, proveedor: "mock", modelo: "chico" });
  });

  it("al guardar fija el modelo elegido y el resultado pasa el esquema de la config", () => {
    const resultado = memoriaDesdeCampos(config.memory, { enabled: true, personaInGit: false, proveedor: "mock", modelo: " chico " });
    expect(resultado).toEqual({ ok: true, memory: { enabled: true, personaInGit: false, model: { provider: "mock", model: "chico" } } });
    if (resultado.ok) expect(AppConfig.safeParse({ ...config, memory: resultado.memory }).success).toBe(true);
  });

  it("activada sin modelo es un error; desactivada conserva el modelo que había", () => {
    expect(memoriaDesdeCampos(config.memory, { enabled: true, personaInGit: true, proveedor: "mock", modelo: " " }).ok).toBe(false);
    const previa = AppConfig.parse({ ...config, memory: { model: { provider: "mock", model: "chico" } } }).memory;
    expect(memoriaDesdeCampos(previa, { enabled: false, personaInGit: true, proveedor: "mock", modelo: "" })).toEqual({
      ok: true,
      memory: { enabled: false, personaInGit: true, model: { provider: "mock", model: "chico" } },
    });
  });
});
