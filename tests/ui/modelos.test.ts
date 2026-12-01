import { describe, expect, it } from "vitest";
import { AppConfig } from "../../src/core/schemas";
import { construirCatalogo, estiloSugerido, mismoModelo, motivoSinConfigurar } from "../../src/app/(ui)/modelos";

const config = AppConfig.parse({
  version: 1,
  user: { name: "Maca", email: "maca@maca.local" },
  defaultModel: { provider: "ollama", model: "qwen3" },
  providers: [
    { id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" },
    { id: "nim", kind: "openai-compatible", baseURL: "https://integrate.api.nvidia.com/v1", apiKeyEnv: "NIM_API_KEY" },
  ],
});

describe("catálogo de modelos para el selector", () => {
  it("deshabilita con motivo el proveedor cuya variable de key falta", () => {
    const catalogo = construirCatalogo(config, [
      { id: "ollama", configured: true, models: ["qwen3", "llama3"] },
      { id: "nim", configured: false },
    ]);
    expect(catalogo.proveedores).toEqual([
      { id: "ollama", configurado: true, motivo: null, modelos: ["qwen3", "llama3"] },
      { id: "nim", configurado: false, motivo: "Falta la variable NIM_API_KEY", modelos: [] },
    ]);
  });

  it("trata un proveedor ausente de la respuesta como no configurado", () => {
    const catalogo = construirCatalogo(config, []);
    expect(catalogo.proveedores.map((p) => p.configurado)).toEqual([false, false]);
  });

  it("un proveedor configurado no tiene motivo", () => {
    const nim = config.providers[1];
    expect(nim).toBeDefined();
    if (!nim) return;
    expect(motivoSinConfigurar(nim, true)).toBeNull();
    expect(motivoSinConfigurar(nim, false)).toBe("Falta la variable NIM_API_KEY");
  });
});

describe("mismoModelo", () => {
  it("compara proveedor y nombre, y trata ausente como igual a ausente", () => {
    expect(mismoModelo(undefined, null)).toBe(true);
    expect(mismoModelo({ provider: "nim", model: "a" }, { provider: "nim", model: "a" })).toBe(true);
    expect(mismoModelo({ provider: "nim", model: "a" }, { provider: "nim", model: "b" })).toBe(false);
    expect(mismoModelo({ provider: "nim", model: "a" }, null)).toBe(false);
  });
});

describe("estiloSugerido", () => {
  it("sugiere el estilo por prefijo sin distinguir mayúsculas", () => {
    expect(estiloSugerido("moonshotai/kimi-k3.1-pro")).toBe("reasoning-effort");
    expect(estiloSugerido("deepseek-chat")).toBe("reasoning-effort");
    expect(estiloSugerido("DeepSeek-ai/DeepSeek-R1")).toBe("reasoning-effort");
    expect(estiloSugerido("openai/gpt-oss-120b")).toBe("reasoning-effort");
    expect(estiloSugerido("gpt-oss:20b")).toBe("reasoning-effort");
    expect(estiloSugerido("nvidia/nemotron-3.5-lightning-30b-a3b")).toBe("chat-template");
    expect(estiloSugerido("qwen/qwen3-235b")).toBe("chat-template");
    expect(estiloSugerido("qwen3")).toBe("chat-template");
  });

  it("devuelve null si no reconoce el modelo", () => {
    expect(estiloSugerido("llama3")).toBeNull();
    expect(estiloSugerido("")).toBeNull();
  });
});
