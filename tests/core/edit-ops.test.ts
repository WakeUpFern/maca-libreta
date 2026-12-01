import { describe, expect, it } from "vitest";
import { applyEdit, editErrorMessage, type EditOp } from "../../src/core/edit-ops";

function expectOk(text: string, op: EditOp) {
  const result = applyEdit(text, op);
  if (!result.ok) throw new Error(`se esperaba ok, llego ${JSON.stringify(result.error)}`);
  return result;
}

describe("replace", () => {
  it("reemplaza la única ocurrencia y reporta el rango del texto nuevo", () => {
    const result = expectOk("uno dos tres", { op: "replace", old_text: "dos", new_text: "DOS!" });
    expect(result).toEqual({ ok: true, text: "uno DOS! tres", changed: { from: 4, to: 8 } });
  });

  it("0 ocurrencias: quote_not_found y el texto original no cambia", () => {
    const text = "uno dos tres";
    const copy = text.slice();
    const result = applyEdit(text, { op: "replace", old_text: "cinco", new_text: "x" });
    expect(result).toEqual({ ok: false, error: { code: "quote_not_found" } });
    expect(text).toBe(copy);
  });

  it("2 ocurrencias: quote_ambiguous con count 2 y el texto no cambia", () => {
    const text = "dos uno dos";
    const copy = text.slice();
    const result = applyEdit(text, { op: "replace", old_text: "dos", new_text: "tres" });
    expect(result).toEqual({ ok: false, error: { code: "quote_ambiguous", count: 2 } });
    expect(text).toBe(copy);
  });

  it("old_text igual a new_text: no_change", () => {
    const result = applyEdit("uno dos", { op: "replace", old_text: "dos", new_text: "dos" });
    expect(result).toEqual({ ok: false, error: { code: "no_change" } });
  });

  it("puede reemplazar por cadena vacía", () => {
    const result = expectOk("uno dos tres", { op: "replace", old_text: " dos", new_text: "" });
    expect(result.ok && result.text).toBe("uno tres");
  });
});

describe("insert_after", () => {
  it("inserta justo después de la única ocurrencia del ancla", () => {
    const result = expectOk("uno dos tres", { op: "insert_after", anchor_text: "dos", new_text: " nuevo" });
    expect(result).toEqual({ ok: true, text: "uno dos nuevo tres", changed: { from: 7, to: 13 } });
  });

  it("0 ocurrencias: quote_not_found", () => {
    const result = applyEdit("uno dos", { op: "insert_after", anchor_text: "tres", new_text: "x" });
    expect(result).toEqual({ ok: false, error: { code: "quote_not_found" } });
  });

  it("2 ocurrencias: quote_ambiguous con count 2", () => {
    const text = "a b a";
    const result = applyEdit(text, { op: "insert_after", anchor_text: "a", new_text: "X" });
    expect(result).toEqual({ ok: false, error: { code: "quote_ambiguous", count: 2 } });
    expect(text).toBe("a b a");
  });

  it("inserta al final del texto", () => {
    const result = expectOk("fin", { op: "insert_after", anchor_text: "fin", new_text: "\n\nnuevo" });
    expect(result.ok && result.text).toBe("fin\n\nnuevo");
  });
});

describe("insert_before", () => {
  it("inserta justo antes de la única ocurrencia del ancla", () => {
    const result = expectOk("uno dos tres", { op: "insert_before", anchor_text: "dos", new_text: "nuevo " });
    expect(result).toEqual({ ok: true, text: "uno nuevo dos tres", changed: { from: 4, to: 10 } });
  });

  it("inserta al inicio del texto", () => {
    const result = expectOk("inicio", { op: "insert_before", anchor_text: "inicio", new_text: "# " });
    expect(result).toEqual({ ok: true, text: "# inicio", changed: { from: 0, to: 2 } });
  });

  it("0 ocurrencias: quote_not_found", () => {
    const result = applyEdit("uno", { op: "insert_before", anchor_text: "dos", new_text: "x" });
    expect(result).toEqual({ ok: false, error: { code: "quote_not_found" } });
  });

  it("2 ocurrencias: quote_ambiguous con count 2", () => {
    const result = applyEdit("ab ab", { op: "insert_before", anchor_text: "ab", new_text: "X" });
    expect(result).toEqual({ ok: false, error: { code: "quote_ambiguous", count: 2 } });
  });
});

describe("delete", () => {
  it("borra la única ocurrencia; el rango de un borrado queda vacío en el punto de corte", () => {
    const result = expectOk("uno dos tres", { op: "delete", old_text: " dos" });
    expect(result).toEqual({ ok: true, text: "uno tres", changed: { from: 3, to: 3 } });
  });

  it("0 ocurrencias: quote_not_found", () => {
    const result = applyEdit("uno", { op: "delete", old_text: "dos" });
    expect(result).toEqual({ ok: false, error: { code: "quote_not_found" } });
  });

  it("2 ocurrencias: quote_ambiguous con count 2 y el texto no cambia", () => {
    const text = "x y x";
    const result = applyEdit(text, { op: "delete", old_text: "x" });
    expect(result).toEqual({ ok: false, error: { code: "quote_ambiguous", count: 2 } });
    expect(text).toBe("x y x");
  });
});

describe("preservación del resto del texto", () => {
  it("preserva \\r\\n byte a byte", () => {
    const text = "linea uno\r\nlinea dos\r\nlinea tres";
    const result = expectOk(text, { op: "replace", old_text: "dos", new_text: "DOS" });
    expect(result.ok && result.text).toBe("linea uno\r\nlinea DOS\r\nlinea tres");
  });

  it("no agrega ni quita salto final", () => {
    const withFinal = expectOk("a dos\n", { op: "replace", old_text: "dos", new_text: "2" });
    expect(withFinal.ok && withFinal.text).toBe("a 2\n");
    const withoutFinal = expectOk("a dos", { op: "replace", old_text: "dos", new_text: "2" });
    expect(withoutFinal.ok && withoutFinal.text).toBe("a 2");
  });

  it("maneja emojis y acentos con rangos UTF-16", () => {
    const text = "café 😀 niño";
    const result = expectOk(text, { op: "insert_after", anchor_text: "😀", new_text: " 🎉" });
    expect(result).toEqual({
      ok: true,
      text: "café 😀 🎉 niño",
      changed: { from: 7, to: 10 },
    });
    if (result.ok) expect(result.text.slice(result.changed.from, result.changed.to)).toBe(" 🎉");
  });
});

describe("editErrorMessage", () => {
  it("devuelve mensajes en español para los tres códigos", () => {
    expect(editErrorMessage({ code: "quote_not_found" })).toMatch(/no aparece/i);
    expect(editErrorMessage({ code: "quote_ambiguous", count: 2 })).toBe(
      "La cita aparece 2 veces; amplíala con texto vecino",
    );
    expect(editErrorMessage({ code: "no_change" })).toMatch(/igual/i);
  });
});
