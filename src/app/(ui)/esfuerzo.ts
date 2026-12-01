import type { GenerationParams, ThinkingParams } from "../../core/schemas";

export type Esfuerzo = "apagado" | "bajo" | "medio" | "alto" | "personalizado";

export const PRESUPUESTOS = { bajo: 1024, medio: 4096, alto: 16384 } as const;

const LIMITES = {
  temperatura: { min: 0, max: 2 },
  topP: { min: 0, max: 1 },
  salida: { min: 256, max: 131072 },
  presupuesto: { min: 128, max: 131072 },
} as const;

/** null = sin configurar. */
export function esfuerzoDe(thinking: ThinkingParams | undefined): Esfuerzo | null {
  if (thinking === undefined) return null;
  if (!thinking.enabled) return "apagado";
  for (const preset of ["bajo", "medio", "alto"] as const) {
    if (thinking.budgetTokens === PRESUPUESTOS[preset]) return preset;
  }
  return "personalizado";
}

export function thinkingDe(esfuerzo: Esfuerzo, presupuesto?: number): ThinkingParams {
  switch (esfuerzo) {
    case "apagado":
      return { enabled: false };
    case "personalizado":
      return presupuesto === undefined ? { enabled: true } : { enabled: true, budgetTokens: presupuesto };
    default:
      return { enabled: true, budgetTokens: PRESUPUESTOS[esfuerzo] };
  }
}

export type CamposAjustes = {
  /** null = no tocar el razonamiento guardado. */
  esfuerzo: Esfuerzo | null;
  presupuesto: string;
  temperatura: string;
  topP: string;
  maxTokens: string;
};

export type ErroresAjustes = Partial<Record<"presupuesto" | "temperatura" | "topP" | "maxTokens", string>>;

export type ResultadoAjustes = { ok: true; params: GenerationParams } | { ok: false; errores: ErroresAjustes };

/** undefined = vacío, null = no es un número. */
function numero(texto: string): number | null | undefined {
  const limpio = texto.trim();
  if (limpio === "") return undefined;
  const valor = Number(limpio);
  return Number.isFinite(valor) ? valor : null;
}

function fueraDeRango(valor: number, min: number, max: number, entero: boolean): boolean {
  return valor < min || valor > max || (entero && !Number.isInteger(valor));
}

/**
 * Convierte los campos del formulario en `GenerationParams`. Vacío = valor del proveedor.
 * `previo` aporta el `thinking` ya guardado cuando el formulario no lo toca.
 */
export function parametrosDe(campos: CamposAjustes, previo?: ThinkingParams): ResultadoAjustes {
  const errores: ErroresAjustes = {};
  const params: GenerationParams = {};

  const temperatura = numero(campos.temperatura);
  if (temperatura === null || (temperatura !== undefined && fueraDeRango(temperatura, LIMITES.temperatura.min, LIMITES.temperatura.max, false))) {
    errores.temperatura = "La temperatura va de 0 a 2. Escribe un número en ese rango o déjala vacía.";
  } else if (temperatura !== undefined) {
    params.temperature = temperatura;
  }

  const topP = numero(campos.topP);
  if (topP === null || (topP !== undefined && (topP <= 0 || fueraDeRango(topP, LIMITES.topP.min, LIMITES.topP.max, false)))) {
    errores.topP = "Top P va de más de 0 hasta 1. Escribe un número en ese rango o déjalo vacío.";
  } else if (topP !== undefined) {
    params.topP = topP;
  }

  const salida = numero(campos.maxTokens);
  if (salida === null || (salida !== undefined && fueraDeRango(salida, LIMITES.salida.min, LIMITES.salida.max, true))) {
    errores.maxTokens = "El máximo de tokens va de 256 a 131072. Escribe un entero en ese rango o déjalo vacío.";
  } else if (salida !== undefined) {
    params.maxOutputTokens = salida;
  }

  let thinking = previo;
  if (campos.esfuerzo !== null) {
    let presupuesto: number | undefined;
    if (campos.esfuerzo === "personalizado") {
      const crudo = numero(campos.presupuesto);
      if (crudo == null || fueraDeRango(crudo, LIMITES.presupuesto.min, LIMITES.presupuesto.max, true)) {
        errores.presupuesto = "El presupuesto va de 128 a 131072 tokens. Escribe un entero en ese rango.";
      } else {
        presupuesto = crudo;
      }
    }
    thinking = thinkingDe(campos.esfuerzo, presupuesto);
  }
  if (thinking !== undefined) params.thinking = thinking;

  const gasto = params.thinking?.enabled ? params.thinking.budgetTokens : undefined;
  if (
    params.maxOutputTokens !== undefined &&
    gasto !== undefined &&
    gasto > params.maxOutputTokens &&
    errores.maxTokens === undefined &&
    errores.presupuesto === undefined
  ) {
    if (campos.esfuerzo === "personalizado") {
      errores.presupuesto = "El presupuesto no puede pasar del máximo de tokens de salida. Súbelo o baja el presupuesto.";
    } else {
      errores.maxTokens = "El máximo de tokens no alcanza para el esfuerzo elegido. Súbelo o baja el esfuerzo.";
    }
  }

  return Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, params };
}
