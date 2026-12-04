import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VistaPrevia } from "../../src/app/(ui)/components/VistaPrevia";

const html = (texto: string) => renderToStaticMarkup(createElement(VistaPrevia, { texto }));

describe("VistaPrevia", () => {
  it("conserva <u> sin atributos", () => {
    expect(html("<u>a</u>")).toContain("<u>a</u>");
  });

  it("quita atributos de <u>", () => {
    const salida = html('<u onclick="x" style="color:red">a</u>');
    expect(salida).toContain("<u>a</u>");
    expect(salida).not.toContain("onclick");
    expect(salida).not.toContain("style");
  });

  it("no deja elementos ni atributos peligrosos", () => {
    const salida = html("<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n\n<iframe src=x></iframe>");
    expect(salida).not.toMatch(/<img|<script|<iframe|onerror/);
  });

  it("neutraliza enlaces javascript:", () => {
    const salida = html('<a href="javascript:alert(1)">x</a>\n\n[y](javascript:alert(1))');
    expect(salida).not.toContain("javascript:");
  });

  it("muestra las tareas como casilla deshabilitada", () => {
    const salida = html("- [x] hecho\n- [ ] falta");
    expect(salida.match(/<input[^>]*type="checkbox"[^>]*>/g)).toHaveLength(2);
    expect(salida).toMatch(/<input[^>]*checked=""[^>]*disabled=""|<input[^>]*disabled=""[^>]*checked=""/);
  });

  it("convierte ~~a~~ en <del>", () => {
    expect(html("~~a~~")).toContain("<del>a</del>");
  });

  it("acepta el color de letra de la paleta en forma canónica", () => {
    expect(html('<span style="color:#00788a">a</span>')).toContain('<span style="color:#00788a">a</span>');
    expect(html('<span style="color: #00788A;">a</span>')).toContain('<span style="color:#00788a">a</span>');
  });

  it("descarta un style con más de una declaración", () => {
    const salida = html('<span style="color:red;position:fixed">a</span>');
    expect(salida).toContain("<span>a</span>");
    expect(salida).not.toContain("style");
  });

  it("descarta colores fuera de la paleta", () => {
    expect(html('<span style="color:#123456">a</span>')).not.toContain("style");
    expect(html('<span style="background-color:#00788a">a</span>')).not.toContain("style");
    expect(html('<mark style="background-color:#ff0000">a</mark>')).toContain("<mark>a</mark>");
  });

  it("acepta el marcatextos de la paleta", () => {
    expect(html('<mark style="background-color:#e0f7fa">a</mark>')).toContain(
      '<mark style="background-color:#e0f7fa">a</mark>',
    );
  });

  it("descarta <script> junto a un color válido", () => {
    const salida = html('<span style="color:#00788a">a<script>alert(1)</script></span>');
    expect(salida).not.toContain("<script");
    expect(salida).toContain('style="color:#00788a"');
  });

  it("no acepta style en otras etiquetas", () => {
    expect(html('<p style="color:#00788a">a</p>')).not.toContain("style");
  });

  it("convierte ==a== en <mark>", () => {
    expect(html("uno ==dos== tres")).toContain("uno <mark>dos</mark> tres");
  });

  it("==**a**== marca el texto con su formato", () => {
    expect(html("==**a**==")).toContain("<mark><strong>a</strong></mark>");
  });

  it("deja == sin pareja como texto y no toca el código", () => {
    expect(html("a == b")).toContain("a == b");
    expect(html("`==a==`")).toContain("<code>==a==</code>");
  });
});
