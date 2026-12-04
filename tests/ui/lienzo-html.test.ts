import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HiloComentario } from "../../src/app/(ui)/components/HiloComentario";
import { MarkdownSeguro } from "../../src/app/(ui)/components/VistaPrevia";
import {
  ALTO_MAX_LIENZO,
  CSP_LIENZO,
  SANDBOX_LIENZO,
  altoDeMensaje,
  documentoLienzo,
} from "../../src/app/(ui)/lienzo-html";

describe("frontera del lienzo HTML", () => {
  it("el sandbox solo permite scripts", () => {
    expect(SANDBOX_LIENZO).toBe("allow-scripts");
  });

  it("la CSP es exactamente la del contrato", () => {
    expect(CSP_LIENZO).toBe(
      "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:",
    );
  });

  it("el srcdoc abre con la CSP antes de cualquier contenido del modelo", () => {
    const doc = documentoLienzo("<script>fetch('/x')</script>");
    expect(doc.startsWith(`<meta http-equiv="Content-Security-Policy" content="${CSP_LIENZO}">`)).toBe(true);
    expect(doc.indexOf("fetch('/x')")).toBeGreaterThan(doc.indexOf("Content-Security-Policy"));
  });

  it("con doctype, la CSP va justo después y antes del contenido", () => {
    const doc = documentoLienzo("<!DOCTYPE html><html><script>x()</script></html>");
    expect(doc.startsWith("<!DOCTYPE html><meta http-equiv=")).toBe(true);
    expect(doc.indexOf("x()")).toBeGreaterThan(doc.indexOf("Content-Security-Policy"));
  });
});

describe("altoDeMensaje", () => {
  const ventana = {};
  const mensaje = (source: unknown, data: unknown) => ({ source, data });

  it("acepta la altura del iframe", () => {
    expect(altoDeMensaje(mensaje(ventana, { type: "maca:altura", alto: 320.2 }), ventana)).toBe(321);
  });

  it("ignora un mensaje que no viene del iframe", () => {
    expect(altoDeMensaje(mensaje({}, { type: "maca:altura", alto: 320 }), ventana)).toBeNull();
    expect(altoDeMensaje(mensaje(null, { type: "maca:altura", alto: 320 }), ventana)).toBeNull();
    expect(altoDeMensaje(mensaje(ventana, { type: "maca:altura", alto: 320 }), null)).toBeNull();
  });

  it("ignora mensajes mal formados", () => {
    const malos = [null, "x", { type: "otro", alto: 1 }, { type: "maca:altura", alto: "9" }, { type: "maca:altura", alto: Number.NaN }, { type: "maca:altura", alto: -5 }];
    for (const data of malos) {
      expect(altoDeMensaje(mensaje(ventana, data), ventana)).toBeNull();
    }
  });

  it("limita el alto a 4000 px", () => {
    expect(altoDeMensaje(mensaje(ventana, { type: "maca:altura", alto: 1e9 }), ventana)).toBe(ALTO_MAX_LIENZO);
    expect(ALTO_MAX_LIENZO).toBe(4000);
  });
});

describe("markdown seguro", () => {
  it("renderiza negrita y no deja pasar HTML peligroso", () => {
    const texto = "**Concepto:** x\n\n<script>alert(1)</script><iframe src=x></iframe>";
    const salida = renderToStaticMarkup(createElement(MarkdownSeguro, { texto }));
    expect(salida).toContain("<strong>Concepto:</strong>");
    expect(salida).not.toMatch(/<script|<iframe/);
  });

  it("el cuerpo de un comentario se ve en negrita", () => {
    const comentario = {
      id: "c_01",
      anchor: { exact: "x", prefix: "", suffix: "" },
      author: "ai",
      kind: "explanation",
      status: "open",
      thread: [{ author: "ai", body: "**negrita** y ==marca==", at: "2026-01-01T00:00:00.000Z" }],
      createdAt: "2026-01-01T00:00:00.000Z",
      range: null,
    } as never;
    const salida = renderToStaticMarkup(
      createElement(HiloComentario, {
        comentario,
        abierto: true,
        ocupado: false,
        enVuelo: false,
        alAbrir: () => {},
        alResolver: () => {},
        alReabrir: () => {},
        alResponder: async () => true,
        alAplicar: () => {},
      }),
    );
    expect(salida).toContain("<strong>negrita</strong>");
    expect(salida).toContain("<mark>marca</mark>");
  });
});
