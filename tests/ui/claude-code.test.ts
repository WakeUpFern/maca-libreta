import { describe, expect, it } from "vitest";
import {
  AVISO_CLAUDE_CODE,
  NIVELES_CLAUDE,
  NOMBRE_CLAUDE_CODE,
  avisoDeProveedor,
  conEsfuerzoClaude,
  etiquetaProveedor,
  mensajeDeError,
  proveedorElegible,
} from "../../src/app/(ui)/claude-code";
import { construirCatalogo } from "../../src/app/(ui)/modelos";
import { AppConfig } from "../../src/core/schemas";

const config = AppConfig.parse({
  version: 1,
  user: { name: "Maca", email: "maca@maca.local" },
  defaultModel: { provider: "claude", model: "claude-sonnet-5-5" },
  providers: [
    { id: "claude", kind: "claude-code" },
    { id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" },
  ],
});

function catalogo(disponible: boolean) {
  return construirCatalogo(config, [
    { id: "claude", configured: disponible, models: ["claude-sonnet-5-5"] },
    { id: "ollama", configured: true },
  ]);
}

describe("proveedor Claude Code en Ajustes", () => {
  it("aparece en el selector con su nombre y los demás con su id", () => {
    const [claude, ollama] = catalogo(true).proveedores;
    expect(claude && etiquetaProveedor(claude)).toBe("Claude Code (tu suscripción)");
    expect(ollama && etiquetaProveedor(ollama)).toBe("ollama");
    expect(NOMBRE_CLAUDE_CODE).toBe("Claude Code (tu suscripción)");
  });

  it("avisa cuando no está disponible y se puede seguir eligiendo", () => {
    const [claude] = catalogo(false).proveedores;
    expect(claude).toBeDefined();
    if (!claude) return;
    expect(avisoDeProveedor(claude)).toBe(
      "Claude Code no está disponible. Instálalo y corre `claude` una vez para iniciar sesión.",
    );
    expect(AVISO_CLAUDE_CODE).toBe(avisoDeProveedor(claude));
    expect(claude.motivo).toBeNull();
    expect(proveedorElegible(claude)).toBe(true);
  });

  it("no avisa cuando está disponible ni para otros proveedores", () => {
    const [claude, ollama] = catalogo(true).proveedores;
    expect(avisoDeProveedor(claude)).toBeNull();
    expect(avisoDeProveedor(ollama)).toBeNull();
    expect(avisoDeProveedor(undefined)).toBeNull();
  });

  it("un proveedor que no es Claude Code sin configurar sigue sin poder elegirse", () => {
    const [, ollama] = construirCatalogo(config, [{ id: "ollama", configured: false }]).proveedores;
    expect(ollama && proveedorElegible(ollama)).toBe(false);
  });

  it("ofrece Esfuerzo de bajo a máximo en español, mapeado a low..max", () => {
    expect(NIVELES_CLAUDE).toEqual([
      { valor: "low", etiqueta: "Bajo" },
      { valor: "medium", etiqueta: "Medio" },
      { valor: "high", etiqueta: "Alto" },
      { valor: "xhigh", etiqueta: "Muy alto" },
      { valor: "max", etiqueta: "Máximo" },
    ]);
  });

  it("guarda el esfuerzo en providers[i].effort sin tocar lo demás", () => {
    const siguiente = conEsfuerzoClaude(config, "claude", "xhigh");
    expect(AppConfig.parse(siguiente).providers[0]).toMatchObject({ id: "claude", kind: "claude-code", effort: "xhigh" });
    expect(siguiente.providers[1]).toEqual(config.providers[1]);
    expect(config.providers[0]).toMatchObject({ effort: "medium" });
  });

  it("muestra el mensaje del error del turno tal cual, sin el código", () => {
    const mensaje = "Claude Code alcanzó tu límite de uso. Espera o cambia de modelo en Ajustes.";
    for (const code of ["rate_limited", "engine_unavailable"]) {
      const texto = mensajeDeError({ code, message: mensaje });
      expect(texto).toBe(mensaje);
      expect(texto).not.toContain(code);
    }
  });
});
