import type { AppConfig, ModelRef, ProviderConfig } from "../../core/schemas";
import { getConfig, getProviders, type ProviderEntry } from "./api";

export type ProveedorCatalogo = {
  id: string;
  configurado: boolean;
  motivo: string | null;
  modelos: string[];
  claudeCode?: true;
};

export type Catalogo = {
  config: AppConfig;
  proveedores: ProveedorCatalogo[];
};

/** Motivo para deshabilitar un proveedor en el selector, o null si se puede elegir. */
export function motivoSinConfigurar(provider: ProviderConfig, configurado: boolean): string | null {
  if (configurado || provider.kind === "claude-code") return null;
  if (!("apiKeyEnv" in provider)) return "Falta su servidor local";
  return `Falta la variable ${provider.apiKeyEnv}`;
}

/** Une la config (sin secretos) con el estado de GET /api/providers. */
export function construirCatalogo(config: AppConfig, entradas: readonly ProviderEntry[]): Catalogo {
  const proveedores = config.providers.map((provider) => {
    const entrada = entradas.find((candidato) => candidato.id === provider.id);
    const configurado = entrada?.configured ?? false;
    return {
      id: provider.id,
      configurado,
      motivo: motivoSinConfigurar(provider, configurado),
      modelos: entrada?.models ?? [],
      ...(provider.kind === "claude-code" ? { claudeCode: true as const } : {}),
    };
  });
  return { config, proveedores };
}

export async function cargarCatalogo(): Promise<Catalogo> {
  const [config, entradas] = await Promise.all([getConfig(), getProviders()]);
  return construirCatalogo(config, entradas);
}

export function mismoModelo(a: ModelRef | null | undefined, b: ModelRef | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.provider === b.provider && a.model === b.model;
}

const PREFIJOS_ESFUERZO = ["moonshotai/kimi", "deepseek", "deepseek-ai/", "openai/", "gpt-oss"];
const PREFIJOS_PLANTILLA = ["nvidia/nemotron", "qwen/", "qwen3"];

/** Cómo suele pedir razonamiento un modelo, por su ID. null = no hay sugerencia. */
export function estiloSugerido(modelo: string): "chat-template" | "reasoning-effort" | null {
  const id = modelo.trim().toLowerCase();
  if (PREFIJOS_ESFUERZO.some((prefijo) => id.startsWith(prefijo)) || id.includes("/gpt-oss")) return "reasoning-effort";
  if (PREFIJOS_PLANTILLA.some((prefijo) => id.startsWith(prefijo))) return "chat-template";
  return null;
}
