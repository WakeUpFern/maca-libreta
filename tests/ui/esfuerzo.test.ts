import { describe, expect, it } from "vitest";
import { esfuerzoDe, parametrosDe, PRESUPUESTOS, thinkingDe, type Esfuerzo } from "../../src/app/(ui)/esfuerzo";
import { GenerationParams } from "../../src/core/schemas";

describe("esfuerzo de razonamiento", () => {
  it.each(["apagado", "bajo", "medio", "alto"] as const)("ida y vuelta del preset %s", (esfuerzo) => {
    expect(esfuerzoDe(thinkingDe(esfuerzo))).toBe(esfuerzo);
  });

  it("los presets guardan su presupuesto", () => {
    expect(thinkingDe("apagado")).toEqual({ enabled: false });
    expect(thinkingDe("bajo")).toEqual({ enabled: true, budgetTokens: PRESUPUESTOS.bajo });
    expect(thinkingDe("alto")).toEqual({ enabled: true, budgetTokens: 16384 });
  });

  it("personalizado usa el presupuesto dado y se lee de vuelta", () => {
    expect(thinkingDe("personalizado", 3000)).toEqual({ enabled: true, budgetTokens: 3000 });
    expect(esfuerzoDe({ enabled: true, budgetTokens: 3000 })).toBe("personalizado");
    expect(esfuerzoDe({ enabled: true })).toBe("personalizado");
  });

  it("sin configurar es null", () => {
    expect(esfuerzoDe(undefined)).toBeNull();
  });
});

const base = { esfuerzo: null, presupuesto: "", temperatura: "", topP: "", maxTokens: "" } as const;

describe("parámetros de generación del formulario", () => {
  it("Alto con temperatura 0.6 produce el objeto que se guarda", () => {
    const resultado = parametrosDe({ ...base, esfuerzo: "alto", temperatura: "0.6" });
    expect(resultado).toEqual({ ok: true, params: { temperature: 0.6, thinking: { enabled: true, budgetTokens: 16384 } } });
  });

  it("vacío no escribe nada y conserva el razonamiento previo", () => {
    expect(parametrosDe(base)).toEqual({ ok: true, params: {} });
    expect(parametrosDe(base, { enabled: false })).toEqual({ ok: true, params: { thinking: { enabled: false } } });
  });

  it("un presupuesto personalizado mayor que el máximo de salida da error en el presupuesto", () => {
    const resultado = parametrosDe({ ...base, esfuerzo: "personalizado", presupuesto: "5000", maxTokens: "2000" });
    expect(resultado).toEqual({
      ok: false,
      errores: { presupuesto: "El presupuesto no puede pasar del máximo de tokens de salida. Súbelo o baja el presupuesto." },
    });
  });

  it("rechaza valores fuera de rango indicando el campo que falló", () => {
    const resultado = parametrosDe({ ...base, temperatura: "3", topP: "0", maxTokens: "100" });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(Object.keys(resultado.errores).sort()).toEqual(["maxTokens", "temperatura", "topP"]);
  });

  it("todo lo que acepta lo acepta también el esquema del servidor", () => {
    const esfuerzos: Esfuerzo[] = ["apagado", "bajo", "medio", "alto", "personalizado"];
    for (const esfuerzo of esfuerzos) {
      const resultado = parametrosDe({ esfuerzo, presupuesto: "2048", temperatura: "1", topP: "0.5", maxTokens: "32768" });
      expect(resultado.ok).toBe(true);
      if (resultado.ok) expect(GenerationParams.safeParse(resultado.params).success).toBe(true);
    }
  });
});
