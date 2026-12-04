import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MarkdownSeguro } from "./components/VistaPrevia";
import type { DibujoVista } from "./dibujos";
import { ALTO_INICIAL_LIENZO, altoDeMensaje, documentoLienzo, SANDBOX_LIENZO } from "./lienzo-html";

const SVG_NS = "http://www.w3.org/2000/svg";
const ALTO_MIN_SVG = 40;
const ALTO_MAX_SVG = 960;

const lienzos = new WeakMap<HTMLElement, Lienzo>();

export function lienzoDe(raiz: HTMLElement): Lienzo | undefined {
  return lienzos.get(raiz);
}

function analizarSvg(marcado: string): Element | null {
  const conEspacio = /^\s*<svg[^>]*\sxmlns=/.test(marcado) ? marcado : marcado.replace(/^(\s*<svg)/, `$1 xmlns="${SVG_NS}"`);
  const documento = new DOMParser().parseFromString(conEspacio, "image/svg+xml");
  return documento.getElementsByTagName("parsererror").length > 0 ? null : documento.documentElement;
}

/** Un dibujo de la nota: SVG viejo ya sanitizado por el servidor, HTML en iframe aislado o markdown sanitizado. */
export class Lienzo {
  readonly raiz: HTMLElement;
  readonly id: string;
  private readonly cuerpo: HTMLElement;
  private readonly leyenda: HTMLElement;
  private formato: DibujoVista["format"] | null = null;
  private contenido: string | null = null;
  private limpieza: (() => void) | null = null;

  constructor(dibujo: DibujoVista) {
    this.id = dibujo.id;
    this.raiz = document.createElement("figure");
    this.raiz.className = "dibujo";
    this.raiz.setAttribute("data-testid", "dibujo");
    this.raiz.setAttribute("data-dibujo", dibujo.id);
    this.cuerpo = document.createElement("div");
    this.cuerpo.className = "dibujo-cuerpo";
    this.leyenda = document.createElement("figcaption");
    this.leyenda.className = "dibujo-titulo";
    this.raiz.append(this.cuerpo, this.leyenda);
    lienzos.set(this.raiz, this);
    this.actualizar(dibujo);
  }

  actualizar(dibujo: DibujoVista): void {
    this.leyenda.textContent = dibujo.title;
    if (dibujo.format === this.formato && dibujo.content === this.contenido) return;
    this.destruir();
    this.formato = dibujo.format;
    this.contenido = dibujo.content;
    this.raiz.setAttribute("data-formato", dibujo.format);
    if (dibujo.format === "html") this.limpieza = this.montarHtml(dibujo);
    else if (dibujo.format === "md") this.limpieza = this.montarMarkdown(dibujo);
    else this.limpieza = this.montarSvg(dibujo);
  }

  /** Libera el listener de mensajes o la raíz de React; el widget la llama al desmontarse. */
  destruir(): void {
    this.limpieza?.();
    this.limpieza = null;
    this.formato = null;
    this.contenido = null;
    this.cuerpo.replaceChildren();
  }

  private montarHtml(dibujo: DibujoVista): () => void {
    const marco = document.createElement("iframe");
    marco.className = "dibujo-html";
    marco.setAttribute("sandbox", SANDBOX_LIENZO);
    marco.setAttribute("title", dibujo.title);
    marco.setAttribute("referrerpolicy", "no-referrer");
    marco.style.height = `${ALTO_INICIAL_LIENZO}px`;
    marco.srcdoc = documentoLienzo(dibujo.content);
    const alRecibir = (evento: MessageEvent) => {
      const alto = altoDeMensaje(evento, marco.contentWindow);
      if (alto !== null) marco.style.height = `${alto}px`;
    };
    window.addEventListener("message", alRecibir);
    this.cuerpo.append(marco);
    return () => window.removeEventListener("message", alRecibir);
  }

  private montarMarkdown(dibujo: DibujoVista): () => void {
    const lugar = document.createElement("div");
    lugar.className = "dibujo-md previa";
    this.cuerpo.append(lugar);
    const raiz: Root = createRoot(lugar);
    raiz.render(createElement(MarkdownSeguro, { texto: dibujo.content }));
    return () => queueMicrotask(() => raiz.unmount());
  }

  private montarSvg(dibujo: DibujoVista): () => void {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 640 240");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", dibujo.title);
    svg.setAttribute("class", "dibujo-svg");
    const origen = analizarSvg(dibujo.content);
    for (const nodo of origen?.children ?? []) svg.appendChild(document.importNode(nodo, true));
    this.cuerpo.append(svg);
    const viewBox = origen?.getAttribute("viewBox");
    if (viewBox) svg.setAttribute("viewBox", viewBox);
    else {
      requestAnimationFrame(() => {
        try {
          const caja = svg.getBBox();
          const alto = Math.min(ALTO_MAX_SVG, Math.max(ALTO_MIN_SVG, Math.ceil(caja.y + caja.height) + 12));
          svg.setAttribute("viewBox", `0 0 640 ${alto}`);
        } catch {
          return;
        }
      });
    }
    return () => {};
  }
}
