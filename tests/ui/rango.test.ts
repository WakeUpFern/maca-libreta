import { describe, expect, it } from "vitest";
import { rangoCambiado } from "../../src/app/(ui)/rango";

describe("rangoCambiado", () => {
  it("encuentra lo que se escribió en medio", () => {
    expect(rangoCambiado("hola mundo", "hola buen mundo")).toEqual({ from: 5, to: 10 });
  });

  it("sin cambios o solo con borrados no hay nada que subrayar", () => {
    expect(rangoCambiado("igual", "igual")).toBeNull();
    expect(rangoCambiado("hola buen mundo", "hola mundo")).toBeNull();
  });

  it("texto agregado al final", () => {
    expect(rangoCambiado("uno", "uno dos")).toEqual({ from: 3, to: 7 });
  });
});
