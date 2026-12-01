import { describe, expect, it } from "vitest";
import { segundosRestantes, textoPeticiones } from "../../src/lib/peticiones";

describe("textoPeticiones", () => {
  it("singular y plural", () => {
    expect(textoPeticiones(1)).toBe("1 petición");
    expect(textoPeticiones(3)).toBe("3 peticiones");
  });
});

describe("segundosRestantes", () => {
  it("cuenta hacia atrás sin bajar de cero", () => {
    expect(segundosRestantes(20_000, 0)).toBe(20);
    expect(segundosRestantes(20_000, 19_500)).toBe(1);
    expect(segundosRestantes(20_000, 30_000)).toBe(0);
  });
});
