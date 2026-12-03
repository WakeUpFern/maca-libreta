import { describe, expect, it } from "vitest";
import { segundosRestantes } from "../../src/lib/peticiones";

describe("segundosRestantes", () => {
  it("cuenta hacia atrás sin bajar de cero", () => {
    expect(segundosRestantes(20_000, 0)).toBe(20);
    expect(segundosRestantes(20_000, 19_500)).toBe(1);
    expect(segundosRestantes(20_000, 30_000)).toBe(0);
  });
});
