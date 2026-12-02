import type { BuddyDecisionEvent } from "../../core/agent/events";
import type { AppConfig, Range } from "../../core/schemas";

/** Ajustes avisa con este evento del `window` que guardó la config. */
export const EVENTO_CONFIG = "maca:config";

export type RouterElegido = "laya" | "jev";

export type CamposProactividad = {
  enabled: boolean;
  router: RouterElegido;
  umbral: number;
  enfriamiento: string;
};

export const UMBRAL_MIN = 0.5;
export const UMBRAL_MAX = 0.99;
export const MAX_DECISIONES = 20;

export function camposProactividadDe(config: AppConfig): CamposProactividad {
  return {
    enabled: config.buddy.enabled,
    router: config.router.kind === "jev" ? "jev" : "laya",
    umbral: config.router.threshold,
    enfriamiento: String(config.buddy.cooldownMinutes),
  };
}

/** Un umbral bajo deja pasar más intervenciones: Maca «habla más». */
export function textoUmbral(umbral: number): string {
  if (umbral < 0.65) return "Habla más";
  if (umbral <= 0.8) return "Equilibrado";
  return "Habla menos";
}

type Resultado = { ok: true; buddy: AppConfig["buddy"]; router: AppConfig["router"] } | { ok: false; error: string };

/** Con la proactividad apagada el router que había (incluso «off») se conserva; al encenderla siempre queda uno elegido. */
export function proactividadDesdeCampos(actual: Pick<AppConfig, "buddy" | "router">, campos: CamposProactividad): Resultado {
  const minutos = Number(campos.enfriamiento);
  if (campos.enfriamiento.trim() === "" || !Number.isFinite(minutos) || minutos < 0 || minutos > 1440) {
    return { ok: false, error: "El enfriamiento va de 0 a 1440 minutos." };
  }
  const umbral = Math.min(UMBRAL_MAX, Math.max(UMBRAL_MIN, campos.umbral));
  const kind = campos.enabled || actual.router.kind !== "off" ? campos.router : "off";
  return {
    ok: true,
    buddy: { enabled: campos.enabled, cooldownMinutes: minutos },
    router: { ...actual.router, kind, threshold: umbral },
  };
}

/** Rango del texto nuevo que cambió respecto del anterior: lo que no comparten por el inicio ni por el final. */
export function rangoCambiado(antes: string, despues: string): Range | null {
  if (antes === despues) return null;
  const tope = Math.min(antes.length, despues.length);
  let inicio = 0;
  while (inicio < tope && antes[inicio] === despues[inicio]) inicio++;
  let fin = 0;
  while (fin < tope - inicio && antes[antes.length - 1 - fin] === despues[despues.length - 1 - fin]) fin++;
  const to = despues.length - fin;
  return to > inicio ? { from: inicio, to } : null;
}

export type DecisionLista = {
  id: string;
  at: string;
  intervene: boolean;
  how: BuddyDecisionEvent["how"];
  confidence: number;
  reason: string;
};

/** Agrega al inicio y se queda con las últimas `MAX_DECISIONES`. */
export function agregarDecision(lista: readonly DecisionLista[], nueva: DecisionLista): DecisionLista[] {
  return [nueva, ...lista].slice(0, MAX_DECISIONES);
}

export const TEXTO_COMO: Record<BuddyDecisionEvent["how"], string> = {
  explicar: "explicar",
  cuestionar: "cuestionar",
  dibujar: "dibujar",
  sugerir: "sugerir",
  callar: "callar",
};

const hora = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function formatearHora(iso: string): string {
  const valor = new Date(iso);
  return Number.isNaN(valor.getTime()) ? "" : hora.format(valor);
}

export const AVISO_JEV =
  "Jev es un servicio externo: el diff de cada cambio que guardas, tu perfil y la memoria de la carpeta salen de tu computadora hacia ese servicio. Con Laya local no sale nada.";

export const COMANDO_BUDDY = "docker compose --profile buddy up -d --build";

export function avisoRouter(
  router: RouterElegido,
  estado: { configured: boolean; reachable: boolean | null } | null,
): string | null {
  if (estado === null) return null;
  if (!estado.configured) {
    return router === "jev"
      ? "Maca no encuentra Jev. Define MACA_ROUTER_URL y MACA_ROUTER_KEY en el .env y reinicia."
      : `Maca no encuentra el router. Define MACA_ROUTER_URL en el .env y levanta Laya con: ${COMANDO_BUDDY}`;
  }
  if (estado.reachable === false) return `El router no responde. Levántalo con: ${COMANDO_BUDDY}`;
  return null;
}
