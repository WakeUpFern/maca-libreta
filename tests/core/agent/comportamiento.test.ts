import { describe, expect, it } from "vitest";
import { cargarComportamiento, parseAcciones } from "../../../src/core/agent/comportamiento";

describe("parseAcciones", () => {
  it("devuelve una clave por encabezado, en el orden del archivo", () => {
    const acciones = parseAcciones("## review\nUno.\n\n## explain\nDos.\n");
    expect(Object.keys(acciones)).toEqual(["review", "explain"]);
    expect(acciones.review).toBe("Uno.");
    expect(acciones.explain).toBe("Dos.");
  });

  it("conserva el texto multilínea, incluidas las líneas vacías interiores", () => {
    const acciones = parseAcciones("## draw\nPrimera línea.\n\nSegunda línea.\n");
    expect(acciones.draw).toBe("Primera línea.\n\nSegunda línea.");
  });

  it("una sección sin texto queda como cadena vacía", () => {
    const acciones = parseAcciones("## ask\n\n## chat\n");
    expect(acciones).toEqual({ ask: "", chat: "" });
  });

  it("una acción desconocida se conserva con su texto y no altera las demás", () => {
    const acciones = parseAcciones("## review\nRevisa.\n## inventada\nNo debería mezclarse.\n");
    expect(acciones.inventada).toBe("No debería mezclarse.");
    expect(acciones.review).toBe("Revisa.");
    expect("explain" in acciones).toBe(false);
  });
});

describe("cargarComportamiento", () => {
  it("lee los archivos de la carpeta y trae un texto para cada acción", () => {
    const comportamiento = cargarComportamiento();
    expect(comportamiento.base.startsWith("Eres el compañero de pensamiento de Maca Libreta.")).toBe(true);
    expect(comportamiento.comentar.startsWith("Modo: COMENTAR.")).toBe(true);
    expect(comportamiento.escribir.startsWith("Modo: ESCRIBIR.")).toBe(true);
    expect(comportamiento.dibujo).toContain("{ejemplo1}");
    expect(comportamiento.instruccionesNota).toContain("{instrucciones}");
    expect(comportamiento.acciones.review).toBe("Revisa la nota completa y deja comentarios donde más valgan.");
    expect(comportamiento.acciones.chat).toBe("");
  });

  it("devuelve la misma lectura en llamadas sucesivas", () => {
    expect(cargarComportamiento()).toBe(cargarComportamiento());
  });
});
