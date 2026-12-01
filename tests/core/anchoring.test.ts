import { describe, expect, it } from "vitest";
import {
  createAnchor,
  findUniqueQuote,
  resolveAnchor,
  similarity,
  type Range,
} from "../../src/core/anchoring";
import type { Anchor } from "../../src/core/schemas";

function anchorFor(text: string, quote: string, occurrence = 0): Anchor {
  let from = -1;
  for (let i = 0; i <= occurrence; i++) from = text.indexOf(quote, from + 1);
  return createAnchor(text, { from, to: from + quote.length });
}

function slice(text: string, range: Range | undefined): string | undefined {
  return range ? text.slice(range.from, range.to) : undefined;
}

describe("findUniqueQuote", () => {
  const text = "uno dos tres dos cuatro";

  it("0 ocurrencias: quote_not_found", () => {
    expect(findUniqueQuote(text, "cinco")).toEqual({ ok: false, code: "quote_not_found" });
  });

  it("1 ocurrencia: devuelve el rango", () => {
    expect(findUniqueQuote(text, "tres")).toEqual({ ok: true, range: { from: 8, to: 12 } });
  });

  it("2 ocurrencias: quote_ambiguous con el conteo", () => {
    expect(findUniqueQuote(text, "dos")).toEqual({ ok: false, code: "quote_ambiguous", count: 2 });
  });

  it("cuenta ocurrencias solapadas", () => {
    expect(findUniqueQuote("aaa", "aa")).toEqual({ ok: false, code: "quote_ambiguous", count: 2 });
  });

  it("una cita vacia no se encuentra", () => {
    expect(findUniqueQuote(text, "")).toEqual({ ok: false, code: "quote_not_found" });
  });
});

describe("createAnchor", () => {
  it("toma hasta 32 caracteres de prefix y suffix", () => {
    const text = "a".repeat(50) + "CITA" + "b".repeat(50);
    const anchor = createAnchor(text, { from: 50, to: 54 });
    expect(anchor).toEqual({ exact: "CITA", prefix: "a".repeat(32), suffix: "b".repeat(32) });
  });

  it("al inicio del texto el prefix es vacio", () => {
    expect(createAnchor("hola mundo", { from: 0, to: 4 })).toEqual({
      exact: "hola",
      prefix: "",
      suffix: " mundo",
    });
  });

  it("al final del texto el suffix es vacio", () => {
    expect(createAnchor("hola mundo", { from: 5, to: 10 })).toEqual({
      exact: "mundo",
      prefix: "hola ",
      suffix: "",
    });
  });

  it("no parte un emoji a la mitad en prefix ni suffix", () => {
    const text = "😀".repeat(20) + "xCITAy" + "🎉".repeat(20);
    const from = 41;
    const anchor = createAnchor(text, { from, to: from + 4 });
    expect(anchor.prefix).toBe("😀".repeat(15) + "x");
    expect(anchor.suffix).toBe("y" + "🎉".repeat(15));
    expect(anchor.prefix.length).toBeLessThanOrEqual(32);
    expect(anchor.suffix.length).toBeLessThanOrEqual(32);
  });

  it("rechaza un rango vacio o fuera del texto", () => {
    expect(() => createAnchor("hola", { from: 2, to: 2 })).toThrow();
    expect(() => createAnchor("hola", { from: 0, to: 9 })).toThrow();
  });
});

describe("similarity", () => {
  it("1 si ambas vacias", () => {
    expect(similarity("", "")).toBe(1);
  });
  it("0 si una esta vacia", () => {
    expect(similarity("abc", "")).toBe(0);
  });
  it("1 - levenshtein/max(len)", () => {
    expect(similarity("kitten", "sitting")).toBeCloseTo(1 - 3 / 7, 10);
    expect(similarity("abc", "abc")).toBe(1);
  });
});

describe("resolveAnchor: tabla de SPEC.md 10.4", () => {
  const base =
    "Introduccion al tema. La casa roja tiene un jardin grande y hermoso. Al fondo hay un rio.";
  const quote = "un jardin grande";

  it("texto sin cambios: mismo rango", () => {
    const anchor = anchorFor(base, quote);
    const from = base.indexOf(quote);
    expect(resolveAnchor(base, anchor)).toEqual({
      range: { from, to: from + quote.length },
      method: "exact",
      score: 1,
    });
  });

  it("se inserta texto antes del ancla: rango desplazado, mismo exact", () => {
    const anchor = anchorFor(base, quote);
    const edited = "NUEVO PARRAFO INSERTADO. " + base;
    const result = resolveAnchor(edited, anchor);
    expect(result?.method).toBe("exact");
    expect(slice(edited, result?.range)).toBe(quote);
    expect(result?.range.from).toBe(base.indexOf(quote) + 25);
  });

  it("exact aparece dos veces; el contexto distingue", () => {
    const text = "Primero: el gato negro duerme. Segundo: el gato negro come.";
    const anchor = anchorFor(text, "el gato negro", 1);
    const result = resolveAnchor(text, anchor);
    expect(result?.method).toBe("exact");
    expect(result?.range.from).toBe(text.lastIndexOf("el gato negro"));
  });

  it("exact aparece dos veces con el mismo contexto: la primera", () => {
    const text = "hola mundo. hola mundo.";
    const anchor: Anchor = { exact: "hola", prefix: "", suffix: "" };
    const result = resolveAnchor(text, anchor);
    expect(result?.range).toEqual({ from: 0, to: 4 });
  });

  it("se cambia una palabra dentro del texto comentado: contexto, exact actualizable", () => {
    const anchor = anchorFor(base, quote);
    const edited = base.replace("un jardin grande", "un jardin enorme");
    const result = resolveAnchor(edited, anchor);
    expect(result?.method).toBe("context");
    expect(slice(edited, result?.range)).toBe("un jardin enorme");
    expect(result?.score).toBeGreaterThanOrEqual(0.5);
  });

  it("se cambian palabras y tambien el contexto, cambio pequeno: aproximada", () => {
    const text =
      "Antes de todo. El zorro marron salta sobre el perro perezoso cada manana. Despues sigue.";
    const anchor = anchorFor(text, "El zorro marron salta sobre el perro perezoso");
    const edited =
      "Antes de nada. El zorro marron salta sobre el perro cansado cada tarde. Luego termina.";
    const result = resolveAnchor(edited, anchor);
    expect(result?.method).toBe("fuzzy");
    expect(result?.score).toBeGreaterThanOrEqual(0.75);
    expect(slice(edited, result?.range)).toBe("El zorro marron salta sobre el perro cansado");
  });

  it("se borra el texto comentado completo: null", () => {
    const anchor = anchorFor(base, quote);
    const edited = "Introduccion al tema. Al fondo hay un rio.";
    expect(resolveAnchor(edited, anchor)).toBeNull();
  });

  it("se borra y se vuelve a escribir igual: se resuelve de nuevo", () => {
    const anchor = anchorFor(base, quote);
    const deleted = "Introduccion al tema. Al fondo hay un rio.";
    expect(resolveAnchor(deleted, anchor)).toBeNull();
    const result = resolveAnchor(base, anchor);
    expect(result?.method).toBe("exact");
    expect(slice(base, result?.range)).toBe(quote);
  });

  it("ancla al inicio (prefix vacio) funciona", () => {
    const text = "Titulo del documento. Resto del contenido.";
    const anchor = anchorFor(text, "Titulo del documento");
    expect(anchor.prefix).toBe("");
    expect(resolveAnchor("Nada. " + text, anchor)?.range.from).toBe(6);
    const edited = text.replace("Titulo", "Titulos");
    const fuzzy = resolveAnchor(edited, anchor);
    expect(slice(edited, fuzzy?.range)).toBe("Titulos del documento");
  });

  it("ancla al final (suffix vacio) funciona", () => {
    const text = "Contenido previo largo. Ultima frase del texto";
    const anchor = anchorFor(text, "Ultima frase del texto");
    expect(anchor.suffix).toBe("");
    const edited = text.replace("frase", "fraze");
    const result = resolveAnchor(edited, anchor);
    expect(slice(edited, result?.range)).toBe("Ultima fraze del texto");
  });

  it("emojis y acentos: rangos UTF-16 correctos", () => {
    const text = "😀 canción ñandú 🎉 la señal 🚀 más allá de 😀 todo";
    const quote = "señal 🚀 más";
    const anchor = anchorFor(text, quote);
    const edited = "🎈🎈 " + text;
    const result = resolveAnchor(edited, anchor);
    expect(result?.range).toEqual({
      from: edited.indexOf(quote),
      to: edited.indexOf(quote) + quote.length,
    });
    expect(slice(edited, result?.range)).toBe(quote);
  });

  it("finales de linea CRLF: funciona sin normalizar", () => {
    const text = "Linea uno\r\nLinea dos con ancla\r\nLinea tres\r\nFin";
    const quote = "ancla\r\nLinea tres";
    const anchor = anchorFor(text, quote);
    const edited = "Cabecera\r\n" + text;
    const result = resolveAnchor(edited, anchor);
    expect(result?.method).toBe("exact");
    expect(slice(edited, result?.range)).toBe(quote);
  });

  it("por contexto con CRLF cambiando una palabra", () => {
    const text = "Primera linea de relleno\r\nEl valor es cuarenta y dos\r\nUltima linea de relleno";
    const anchor = anchorFor(text, "El valor es cuarenta y dos");
    const edited = text.replace("cuarenta y dos", "cuarenta y tres");
    const result = resolveAnchor(edited, anchor);
    expect(result?.method).toBe("context");
    expect(slice(edited, result?.range)).toBe("El valor es cuarenta y tres");
  });

  it("no hay aproximada si exact tiene menos de 8 caracteres", () => {
    const text = "algo de texto aqui. corto. mas texto despues.";
    const anchor = anchorFor(text, "corto");
    expect(resolveAnchor("algo diferente. corta. otro final.", anchor)).toBeNull();
  });
});

function pseudoRandomText(length: number): string {
  let seed = 12345;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  const parts: string[] = [];
  let size = 0;
  while (size < length) {
    const wordLen = 2 + (next() % 8);
    let word = "";
    for (let i = 0; i < wordLen; i++) word += String.fromCharCode(97 + (next() % 26));
    parts.push(word);
    size += word.length + 1;
  }
  return parts.join(" ").slice(0, length);
}

describe("resolveAnchor: rendimiento", () => {
  const big = pseudoRandomText(200_000);

  it("ancla huerfana en una nota de 200 000 caracteres: menos de 500 ms", () => {
    const anchor: Anchor = {
      exact: "esta frase jamas aparece en el texto generado al azar",
      prefix: "antes de la frase que no existe",
      suffix: "despues de la frase tampoco",
    };
    const start = performance.now();
    const result = resolveAnchor(big, anchor);
    const elapsed = performance.now() - start;
    expect(result).toBeNull();
    expect(elapsed).toBeLessThan(500);
  });

  it("ancla aproximada en una nota de 200 000 caracteres: menos de 500 ms", () => {
    const from = 150_000;
    const quote = big.slice(from, from + 80);
    const edited = big.slice(0, from + 40) + "XX" + big.slice(from + 42);
    const anchor: Anchor = { exact: quote, prefix: "contexto perdido", suffix: "contexto perdido" };
    const start = performance.now();
    const result = resolveAnchor(edited, anchor);
    const elapsed = performance.now() - start;
    expect(result?.method).toBe("fuzzy");
    expect(elapsed).toBeLessThan(500);
  });

  it("texto muy repetitivo de 200 000 caracteres: menos de 500 ms", () => {
    const repetitive = "palabra otra ".repeat(15_400).slice(0, 200_000);
    const anchor: Anchor = {
      exact: "palabra otra palabra distinta otra palabra otra",
      prefix: "palabra otra palabra otra ",
      suffix: " palabra otra palabra otra",
    };
    const start = performance.now();
    resolveAnchor(repetitive, anchor);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
