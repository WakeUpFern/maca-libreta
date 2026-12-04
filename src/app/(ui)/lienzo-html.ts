/**
 * Frontera de seguridad del lienzo HTML. El documento corre en un iframe con
 * sandbox="allow-scripts" (sin allow-same-origin, allow-top-navigation, formularios ni ventanas)
 * y con esta CSP al inicio del srcdoc. El HTML nunca se inserta en el DOM de Maca.
 */
export const SANDBOX_LIENZO = "allow-scripts";

export const CSP_LIENZO =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";

export const ALTO_MAX_LIENZO = 4000;
export const ALTO_INICIAL_LIENZO = 160;
export const TIPO_ALTURA = "maca:altura";

const METAETIQUETA_CSP = `<meta http-equiv="Content-Security-Policy" content="${CSP_LIENZO}">`;

const MIDE_ALTURA = `<script>(()=>{const e=()=>parent.postMessage({type:${JSON.stringify(TIPO_ALTURA)},alto:document.documentElement.offsetHeight},"*");addEventListener("load",e);new ResizeObserver(e).observe(document.documentElement);})()</script>`;

const DOCTYPE = /^\s*<!doctype[^>]*>/i;

/**
 * srcdoc del iframe: la CSP va antes de cualquier contenido del modelo. Si el documento abre con
 * doctype, la CSP va justo después para no mandar al navegador a modo quirks; el doctype no ejecuta nada.
 */
export function documentoLienzo(html: string): string {
  const preludio = METAETIQUETA_CSP + MIDE_ALTURA;
  const doctype = DOCTYPE.exec(html)?.[0] ?? "";
  return doctype + preludio + html.slice(doctype.length);
}

/** Alto pedido por un mensaje del iframe, limitado a ALTO_MAX_LIENZO; null si el mensaje no es de altura o no viene de ese iframe. */
export function altoDeMensaje(evento: { source: unknown; data: unknown }, ventanaIframe: unknown): number | null {
  if (ventanaIframe === null || ventanaIframe === undefined || evento.source !== ventanaIframe) return null;
  const datos = evento.data;
  if (typeof datos !== "object" || datos === null) return null;
  const { type, alto } = datos as { type?: unknown; alto?: unknown };
  if (type !== TIPO_ALTURA || typeof alto !== "number" || !Number.isFinite(alto) || alto < 0) return null;
  return Math.min(Math.ceil(alto), ALTO_MAX_LIENZO);
}
