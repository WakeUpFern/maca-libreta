import type { AppConfig, MemoryConfig, ModelRef } from "../../core/schemas";

export type CamposMemoria = {
  enabled: boolean;
  personaInGit: boolean;
  proveedor: string;
  modelo: string;
};

/** Valores iniciales del formulario: sin modelo propio, la memoria usa el modelo por defecto de la app. */
export function camposMemoriaDe(config: AppConfig): CamposMemoria {
  const modelo: ModelRef = config.memory.model ?? config.defaultModel;
  return {
    enabled: config.memory.enabled,
    personaInGit: config.memory.personaInGit,
    proveedor: modelo.provider,
    modelo: modelo.model,
  };
}

/** La consolidación solo corre con un modelo explícito: al activarla sin uno, el formulario siempre lo fija. */
export function memoriaDesdeCampos(actual: MemoryConfig, campos: CamposMemoria): { ok: true; memory: MemoryConfig } | { ok: false; error: string } {
  const modelo = campos.modelo.trim();
  if (campos.enabled && modelo === "") return { ok: false, error: "Escribe el nombre del modelo de la memoria." };
  const model: ModelRef | undefined = modelo === "" ? actual.model : { provider: campos.proveedor, model: modelo };
  return {
    ok: true,
    memory: { enabled: campos.enabled, personaInGit: campos.personaInGit, ...(model ? { model } : {}) },
  };
}
