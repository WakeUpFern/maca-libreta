import type { AppConfig, ProviderConfig } from "../../core/schemas";

type ProveedorClaudeCode = Extract<ProviderConfig, { kind: "claude-code" }>;

export type EsfuerzoClaude = ProveedorClaudeCode["effort"];

export const NOMBRE_CLAUDE_CODE = "Claude Code (tu suscripción)";

export const AVISO_CLAUDE_CODE = "Claude Code no está disponible. Instálalo y corre `claude` una vez para iniciar sesión.";

export const NIVELES_CLAUDE: readonly { valor: EsfuerzoClaude; etiqueta: string }[] = [
  { valor: "low", etiqueta: "Bajo" },
  { valor: "medium", etiqueta: "Medio" },
  { valor: "high", etiqueta: "Alto" },
  { valor: "xhigh", etiqueta: "Muy alto" },
  { valor: "max", etiqueta: "Máximo" },
];

type ProveedorElegible = { id: string; configurado: boolean; claudeCode?: true };

/** Texto del selector: Claude Code lleva su nombre propio, el resto su id. */
export function etiquetaProveedor(proveedor: Pick<ProveedorElegible, "id" | "claudeCode">): string {
  return proveedor.claudeCode ? NOMBRE_CLAUDE_CODE : proveedor.id;
}

/** Claude Code siempre se puede elegir: si no está disponible, el turno falla con `engine_unavailable`. */
export function proveedorElegible(proveedor: ProveedorElegible): boolean {
  return proveedor.configurado || proveedor.claudeCode === true;
}

/** Aviso permanente junto al selector, o null si no hace falta. */
export function avisoDeProveedor(proveedor: ProveedorElegible | undefined): string | null {
  return proveedor?.claudeCode && !proveedor.configurado ? AVISO_CLAUDE_CODE : null;
}

export function proveedorClaudeCode(config: AppConfig, id: string): ProveedorClaudeCode | undefined {
  const proveedor = config.providers.find((entrada) => entrada.id === id);
  return proveedor?.kind === "claude-code" ? proveedor : undefined;
}

/** Copia de `config` con el esfuerzo del proveedor `id` cambiado. */
export function conEsfuerzoClaude(config: AppConfig, id: string, effort: EsfuerzoClaude): AppConfig {
  return {
    ...config,
    providers: config.providers.map((proveedor) =>
      proveedor.id === id && proveedor.kind === "claude-code" ? { ...proveedor, effort } : proveedor,
    ),
  };
}

/** Texto que ve la persona ante un `error` del turno: el mensaje del evento, sin el código. */
export function mensajeDeError(evento: { code: string; message: string }): string {
  return evento.message;
}
