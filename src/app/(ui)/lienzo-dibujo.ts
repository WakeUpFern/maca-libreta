import type { DibujoVista } from "./dibujos";

/** Elementos de cada dibujo que ya se mostraron: evita repetir la animación si el widget se recrea. */
export type Registro = Map<string, number>;

const MS_POR_ELEMENTO = 400;
const MS_TEXTO = 200;
const CURVA = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const SVG_NS = "http://www.w3.org/2000/svg";
const ALTO_MIN = 40;
const ALTO_MAX = 960;

const lienzos = new WeakMap<HTMLElement, Lienzo>();

export function lienzoDe(raiz: HTMLElement): Lienzo | undefined {
  return lienzos.get(raiz);
}

function movimientoReducido(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function analizar(marcado: string): Element | null {
  const conEspacio = /^\s*<svg[^>]*\sxmlns=/.test(marcado) ? marcado : marcado.replace(/^(\s*<svg)/, `$1 xmlns="${SVG_NS}"`);
  const documento = new DOMParser().parseFromString(conEspacio, "image/svg+xml");
  return documento.getElementsByTagName("parsererror").length > 0 ? null : documento.documentElement;
}

/** Nodos y viewBox de un dibujo. El marcado viene de la API, que ya lo sanitizó. */
function nodosDe(dibujo: DibujoVista): { nodos: Element[]; viewBox: string | null } {
  if (dibujo.svg !== null) {
    const raiz = analizar(dibujo.svg);
    return { nodos: raiz ? [...raiz.children] : [], viewBox: raiz?.getAttribute("viewBox") ?? null };
  }
  const nodos: Element[] = [];
  for (const elemento of dibujo.elementos) {
    if (!elemento) continue;
    const envuelto = analizar(`<svg xmlns="${SVG_NS}">${elemento}</svg>`);
    if (envuelto?.firstElementChild) nodos.push(envuelto.firstElementChild);
  }
  return { nodos, viewBox: null };
}

function esperarCuadros(accion: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(accion));
}

function animarElemento(elemento: SVGElement, retraso: number): void {
  if (elemento.localName === "text") {
    elemento.style.opacity = "0";
    esperarCuadros(() => {
      elemento.style.transition = `opacity ${MS_TEXTO}ms ${CURVA} ${retraso}ms`;
      elemento.style.opacity = "1";
    });
    return;
  }
  let largo = 0;
  try {
    largo = (elemento as unknown as SVGGeometryElement).getTotalLength();
  } catch {
    return;
  }
  if (!(largo > 0)) return;
  elemento.style.strokeDasharray = String(largo);
  elemento.style.strokeDashoffset = String(largo);
  esperarCuadros(() => {
    elemento.style.transition = `stroke-dashoffset ${MS_POR_ELEMENTO}ms ${CURVA} ${retraso}ms`;
    elemento.style.strokeDashoffset = "0";
  });
  elemento.addEventListener(
    "transitionend",
    () => {
      elemento.style.strokeDasharray = "";
      elemento.style.strokeDashoffset = "";
      elemento.style.transition = "";
    },
    { once: true },
  );
}

export class Lienzo {
  readonly raiz: HTMLElement;
  readonly id: string;
  private readonly svg: SVGSVGElement;
  private readonly leyenda: HTMLElement;
  private mostrados = 0;
  private cola = 0;

  constructor(
    private readonly registro: Registro,
    dibujo: DibujoVista,
  ) {
    this.id = dibujo.id;
    this.raiz = document.createElement("figure");
    this.raiz.className = "dibujo";
    this.raiz.setAttribute("data-testid", "dibujo");
    this.raiz.setAttribute("data-dibujo", dibujo.id);
    this.svg = document.createElementNS(SVG_NS, "svg");
    this.svg.setAttribute("viewBox", "0 0 640 240");
    this.svg.setAttribute("role", "img");
    this.svg.setAttribute("class", "dibujo-svg");
    this.leyenda = document.createElement("figcaption");
    this.leyenda.className = "dibujo-titulo";
    this.raiz.append(this.svg, this.leyenda);
    lienzos.set(this.raiz, this);
    this.actualizar(dibujo);
  }

  actualizar(dibujo: DibujoVista): void {
    this.leyenda.textContent = dibujo.title;
    this.svg.setAttribute("aria-label", dibujo.title);
    const { nodos, viewBox } = nodosDe(dibujo);
    const base = this.registro.get(this.id) ?? (dibujo.animar && !movimientoReducido() ? 0 : Number.POSITIVE_INFINITY);
    const ahora = performance.now();
    for (let i = this.mostrados; i < nodos.length; i++) {
      const nodo = this.svg.appendChild(document.importNode(nodos[i] as Element, true));
      if (i >= base && nodo instanceof SVGElement) {
        const retraso = Math.max(0, this.cola - ahora);
        this.cola = ahora + retraso + (nodo.localName === "text" ? MS_TEXTO : MS_POR_ELEMENTO);
        animarElemento(nodo, retraso);
      }
    }
    this.mostrados = Math.max(this.mostrados, nodos.length);
    this.registro.set(this.id, Math.max(base, this.mostrados));
    if (viewBox) this.svg.setAttribute("viewBox", viewBox);
    else requestAnimationFrame(() => this.ajustarAlto());
  }

  private ajustarAlto(): void {
    try {
      const caja = this.svg.getBBox();
      const alto = Math.min(ALTO_MAX, Math.max(ALTO_MIN, Math.ceil(caja.y + caja.height) + 12));
      this.svg.setAttribute("viewBox", `0 0 640 ${alto}`);
    } catch {
      return;
    }
  }
}
