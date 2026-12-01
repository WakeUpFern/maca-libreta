import { describe, expect, it } from "vitest";
import { fechaRelativa, parsearPatch } from "../../src/app/(ui)/historial-diff";

const PATCH = [
  "diff --git a/plan.md b/plan.md",
  "index 1111111..2222222 100644",
  "--- a/plan.md",
  "+++ b/plan.md",
  "@@ -1,3 +1,3 @@",
  " # Plan",
  "-La memoria vive en el hipocampo.",
  "+La memoria vive en el hipocampo (revisado).",
  "--- una línea que empieza con guion",
  "",
].join("\n");

describe("parsearPatch", () => {
  it("clasifica cabecera, hunk, cambios y contexto", () => {
    const lineas = parsearPatch(PATCH);
    expect(lineas.slice(0, 5).map((linea) => linea.tipo)).toEqual([
      "cabecera",
      "cabecera",
      "cabecera",
      "cabecera",
      "hunk",
    ]);
    expect(lineas[5]).toEqual({ tipo: "contexto", texto: " # Plan" });
    expect(lineas[6]).toEqual({ tipo: "quita", texto: "-La memoria vive en el hipocampo." });
    expect(lineas[7]).toEqual({ tipo: "anade", texto: "+La memoria vive en el hipocampo (revisado)." });
  });

  it("trata un guion dentro de un hunk como quitar, no como cabecera", () => {
    const lineas = parsearPatch(PATCH);
    expect(lineas[8]).toEqual({ tipo: "quita", texto: "--- una línea que empieza con guion" });
  });

  it("devuelve una sola línea de cabecera vacía para un patch vacío", () => {
    expect(parsearPatch("")).toEqual([{ tipo: "cabecera", texto: "" }]);
  });
});

describe("fechaRelativa", () => {
  const ahora = Date.parse("2026-12-01T12:00:00.000Z");

  it("usa minutos, horas y días para lo reciente", () => {
    expect(fechaRelativa("2026-12-01T11:55:00.000Z", ahora)).toBe("hace 5 min");
    expect(fechaRelativa("2026-12-01T09:00:00.000Z", ahora)).toBe("hace 3 h");
    expect(fechaRelativa("2026-11-30T12:00:00.000Z", ahora)).toBe("ayer");
  });

  it("dice justo ahora para un commit de hace segundos", () => {
    expect(fechaRelativa("2026-12-01T11:59:40.000Z", ahora)).toBe("justo ahora");
  });

  it("devuelve cadena vacía para una fecha inválida", () => {
    expect(fechaRelativa("no es fecha", ahora)).toBe("");
  });
});
