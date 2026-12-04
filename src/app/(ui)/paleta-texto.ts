/**
 * Paleta fija para el color de letra y el marcatextos (SPEC §2, «Editor visual»).
 * Cada color tiene un tono de letra con contraste AA sobre `superficie` y un tono claro de fondo
 * sobre el que la `tinta` se lee. Los valores salen de la guía de diseño: tinta, sus grises,
 * acento-texto y los tonos de estado; el resto sigue la misma luminosidad.
 */
export type ColorPaleta = {
  readonly id: string;
  readonly nombre: string;
  readonly letra: `#${string}`;
  readonly fondo: `#${string}`;
};

export const PALETA: readonly ColorPaleta[] = [
  { id: "amarillo", nombre: "Amarillo", letra: "#8a5a00", fondo: "#fff1a8" },
  { id: "tinta", nombre: "Tinta", letra: "#1a1f36", fondo: "#e3e5ec" },
  { id: "gris", nombre: "Gris", letra: "#6b7085", fondo: "#eef0f4" },
  { id: "cian", nombre: "Cian", letra: "#00788a", fondo: "#e0f7fa" },
  { id: "verde", nombre: "Verde", letra: "#18794c", fondo: "#dcf3e6" },
  { id: "coral", nombre: "Coral", letra: "#c8372d", fondo: "#fde3df" },
  { id: "azul", nombre: "Azul", letra: "#2f55b4", fondo: "#e2eafb" },
  { id: "morado", nombre: "Morado", letra: "#7340a8", fondo: "#efe5f8" },
];

/** El marcatextos amarillo se guarda como `==texto==`; los demás como `<mark style>`. */
export const FONDO_MARCATEXTOS = "#fff1a8";

export type TipoColor = "letra" | "fondo";

const PROPIEDAD: Record<TipoColor, string> = { letra: "color", fondo: "background-color" };
const ETIQUETA: Record<TipoColor, string> = { letra: "span", fondo: "mark" };

const COLORES: Record<TipoColor, ReadonlySet<string>> = {
  letra: new Set(PALETA.map((c) => c.letra)),
  fondo: new Set(PALETA.map((c) => c.fondo)),
};

export function enPaleta(tipo: TipoColor, color: string): boolean {
  return COLORES[tipo].has(color.toLowerCase());
}

export function colorDePaleta(tipo: TipoColor, color: string): ColorPaleta | undefined {
  const buscado = color.toLowerCase();
  return PALETA.find((c) => c[tipo] === buscado);
}

/** El `style` canónico que se escribe en el `.md`. */
export function estiloCanonico(tipo: TipoColor, color: string): string {
  return `${PROPIEDAD[tipo]}:${color.toLowerCase()}`;
}

export function aperturaColor(tipo: TipoColor, color: string): string {
  return `<${ETIQUETA[tipo]} style="${estiloCanonico(tipo, color)}">`;
}

export function cierreColor(tipo: TipoColor): string {
  return `</${ETIQUETA[tipo]}>`;
}

const DECLARACION = /^\s*([a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;?\s*$/;

/**
 * Valida el `style` de un `<span>` (color de letra) o `<mark>` (marcatextos): exactamente una
 * declaración de la propiedad de esa etiqueta con un color de la paleta. Devuelve la forma
 * canónica o `null` si hay que descartarlo.
 */
export function estiloPermitido(etiqueta: string, estilo: string): string | null {
  const tipo: TipoColor | null = etiqueta === "span" ? "letra" : etiqueta === "mark" ? "fondo" : null;
  if (tipo === null) return null;
  const partes = DECLARACION.exec(estilo);
  if (!partes) return null;
  const [, propiedad, color] = partes;
  if (propiedad !== PROPIEDAD[tipo] || color === undefined || !enPaleta(tipo, color)) return null;
  return estiloCanonico(tipo, color);
}

/** Todos los `style` canónicos aceptados, por etiqueta; el sanitizador los usa como lista blanca. */
export const ESTILOS_PERMITIDOS: Record<"span" | "mark", readonly string[]> = {
  span: PALETA.map((c) => estiloCanonico("letra", c.letra)),
  mark: PALETA.map((c) => estiloCanonico("fondo", c.fondo)),
};
