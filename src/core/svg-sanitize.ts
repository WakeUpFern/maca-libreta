import DOMPurify from "isomorphic-dompurify";

export type SanitizeResult =
  | { ok: true; svg: string; height: number; elementCount: number }
  | { ok: false; code: "empty_drawing" | "invalid_svg" };

type Sanitized = { root: Element; height: number; drawables: Element[] };

const WIDTH = 640;
const MAX_HEIGHT = 960;
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

const ELEMENTS = new Set(["svg", "g", "path", "line", "polyline", "circle", "text"]);
const DRAWABLES = new Set(["path", "line", "polyline", "circle", "text"]);
const ATTRIBUTES = new Set([
  "viewBox",
  "xmlns",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "cx",
  "cy",
  "r",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill",
  "font-size",
  "text-anchor",
]);
const INHERITABLE = [
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "fill",
  "font-size",
  "text-anchor",
] as const;
const INK = /^(currentColor|var\(--maca-ink(-\d+)?\))$/;

function isElement(node: ChildNode): node is Element {
  return node.nodeType === ELEMENT_NODE;
}

function parseHeight(root: Element): number {
  const viewBox = root.getAttribute("viewBox")?.trim().split(/[\s,]+/) ?? [];
  const candidates = [viewBox[3], root.getAttribute("height")];
  for (const candidate of candidates) {
    const value = Number.parseFloat(candidate ?? "");
    if (Number.isFinite(value)) {
      return Math.min(MAX_HEIGHT, Math.max(1, Math.round(value)));
    }
  }
  return MAX_HEIGHT;
}

function cleanStroke(value: string): string {
  return INK.test(value.trim()) ? value.trim() : "currentColor";
}

function cleanFill(element: Element, value: string): string {
  const trimmed = value.trim();
  if (trimmed === "none") return "none";
  if (element.nodeName === "text" && INK.test(trimmed)) return trimmed;
  return element.nodeName === "text" ? "currentColor" : "none";
}

function cleanElement(element: Element, inherited: ReadonlyMap<string, string> = new Map()): void {
  const own = new Map(inherited);
  for (const name of INHERITABLE) {
    const value = element.getAttribute(name);
    if (value !== null) own.set(name, value);
  }
  if (DRAWABLES.has(element.nodeName)) {
    for (const [name, value] of own) {
      if (!element.hasAttribute(name)) element.setAttribute(name, value);
    }
  }
  for (const child of [...element.childNodes]) {
    if (isElement(child)) {
      if (ELEMENTS.has(child.nodeName)) cleanElement(child, own);
      else child.remove();
    } else if (child.nodeType !== TEXT_NODE) {
      child.remove();
    }
  }
  for (const attribute of [...element.attributes]) {
    if (!ATTRIBUTES.has(attribute.name)) {
      element.removeAttribute(attribute.name);
    } else if (attribute.name === "stroke") {
      element.setAttribute("stroke", cleanStroke(attribute.value));
    } else if (attribute.name === "fill") {
      element.setAttribute("fill", cleanFill(element, attribute.value));
    }
  }
}

function drawablesIn(element: Element): Element[] {
  const found: Element[] = [];
  for (const child of element.children) {
    if (DRAWABLES.has(child.nodeName)) found.push(child);
    found.push(...drawablesIn(child));
  }
  return found;
}

function sanitizeDocument(input: string): Sanitized | "invalid_svg" | "empty_drawing" {
  const fragment = DOMPurify.sanitize(input, {
    USE_PROFILES: { svg: true },
    RETURN_DOM_FRAGMENT: true,
  });
  const roots = [...fragment.childNodes].filter(isElement);
  const [root] = roots;
  if (roots.length !== 1 || root?.nodeName !== "svg") return "invalid_svg";

  const height = parseHeight(root);
  cleanElement(root);
  root.setAttribute("viewBox", `0 0 ${WIDTH} ${height}`);

  const drawables = drawablesIn(root);
  if (drawables.length === 0) return "empty_drawing";
  return { root, height, drawables };
}

/** DOMPurify (perfil SVG) + allowlist propia de §11.1. Idempotente: sanitize(sanitize(x).svg) === sanitize(x).svg */
export function sanitizeSvg(input: string): SanitizeResult {
  const sanitized = sanitizeDocument(input);
  if (typeof sanitized === "string") return { ok: false, code: sanitized };
  return {
    ok: true,
    svg: sanitized.root.outerHTML,
    height: sanitized.height,
    elementCount: sanitized.drawables.length,
  };
}

/** Elementos dibujables del SVG ya sanitizado, en orden de documento, serializados uno por uno (para streaming). */
export function drawableElements(sanitizedSvg: string): string[] {
  const sanitized = sanitizeDocument(sanitizedSvg);
  if (typeof sanitized === "string") return [];
  return sanitized.drawables.map((element) => element.outerHTML);
}

/** Árbol del SVG ya sanitizado, para analizar su geometría. null si no es un SVG con trazos. */
export function parseSanitizedSvg(sanitizedSvg: string): { root: Element; height: number; drawables: Element[] } | null {
  const sanitized = sanitizeDocument(sanitizedSvg);
  return typeof sanitized === "string" ? null : sanitized;
}
