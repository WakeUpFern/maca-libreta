import { describe, expect, it } from "vitest";
import { cargarComportamiento, parseAcciones } from "../../../src/core/agent/comportamiento";

describe("parseAcciones", () => {
  it("devuelve una clave por encabezado, en el orden del archivo", () => {
    const acciones = parseAcciones("## think\nUno.\n\n## ask\nDos.\n");
    expect(Object.keys(acciones)).toEqual(["think", "ask"]);
    expect(acciones.think).toBe("Uno.");
    expect(acciones.ask).toBe("Dos.");
  });

  it("conserva el texto multilínea, incluidas las líneas vacías interiores", () => {
    const acciones = parseAcciones("## think\nPrimera línea.\n\nSegunda línea.\n");
    expect(acciones.think).toBe("Primera línea.\n\nSegunda línea.");
  });

  it("una sección sin texto queda como cadena vacía", () => {
    const acciones = parseAcciones("## ask\n\n## reply\n");
    expect(acciones).toEqual({ ask: "", reply: "" });
  });

  it("una acción desconocida se conserva con su texto y no altera las demás", () => {
    const acciones = parseAcciones("## think\nRevisa.\n## inventada\nNo debería mezclarse.\n");
    expect(acciones.inventada).toBe("No debería mezclarse.");
    expect(acciones.think).toBe("Revisa.");
    expect("ask" in acciones).toBe(false);
  });
});

describe("cargarComportamiento", () => {
  it("lee los archivos de la carpeta y trae un texto para cada acción", () => {
    const comportamiento = cargarComportamiento();
    expect(comportamiento.base.startsWith("Eres el compañero de pensamiento de Maca Libreta.")).toBe(true);
    expect(comportamiento.base).toContain("Cambia el texto de la nota solo cuando la persona lo pide de forma explícita");
    expect(comportamiento.dibujo).toContain("{ejemplo1}");
    expect(comportamiento.instruccionesNota).toContain("{instrucciones}");
    expect(Object.keys(comportamiento.acciones)).toEqual(["think", "pista", "ask", "reply", "apply"]);
  });

  it("devuelve la misma lectura en llamadas sucesivas", () => {
    expect(cargarComportamiento()).toBe(cargarComportamiento());
  });
});
