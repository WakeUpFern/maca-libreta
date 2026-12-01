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
});
