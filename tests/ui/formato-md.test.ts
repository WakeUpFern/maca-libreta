import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import {
  alternarFormato,
  bloqueActivo,
  fijarBloque,
  formatosActivos,
  insertarBloqueCodigo,
  insertarEnlace,
  insertarSeparador,
} from "../../src/app/(ui)/formato-md";

type Seleccion = { from: number; to: number };

/** `|` es el cursor y `[...]` la selección. `\[` y `\]` son corchetes literales del documento. */
function leer(marcado: string): { doc: string; seleccion: Seleccion } {
  let doc = "";
  let desde = 0;
  let hasta = 0;
  for (let i = 0; i < marcado.length; i++) {
    const c = marcado[i];
    if (c === "\\" && (marcado[i + 1] === "[" || marcado[i + 1] === "]")) {
      doc += marcado[i + 1];
      i++;
    } else if (c === "|") {
      desde = doc.length;
      hasta = doc.length;
    } else if (c === "[") {
      desde = doc.length;
    } else if (c === "]") {
      hasta = doc.length;
    } else {
      doc += c;
    }
  }
  return { doc, seleccion: { from: desde, to: hasta } };
}

function marcar(doc: string, { from, to }: Seleccion): string {
  if (from === to) return `${doc.slice(0, from)}|${doc.slice(from)}`;
  return `${doc.slice(0, from)}[${doc.slice(from, to)}]${doc.slice(to)}`;
}

function aplicar(
  doc: string,
  seleccion: EditorSelection,
  fn: (state: EditorState) => TransactionSpec,
): { doc: string; seleccion: EditorSelection } {
  const state = EditorState.create({
    doc,
    selection: seleccion,
    extensions: EditorState.allowMultipleSelections.of(true),
  });
  const siguiente = state.update(fn(state)).state;
  return { doc: siguiente.doc.toString(), seleccion: siguiente.selection };
}

/** Aplica `fn` a un texto con marcas y devuelve el resultado con las mismas marcas. */
function correr(marcado: string, fn: (state: EditorState) => TransactionSpec): string {
  const { doc, seleccion } = leer(marcado);
  const resultado = aplicar(doc, EditorSelection.single(seleccion.from, seleccion.to), fn);
  return marcar(resultado.doc, resultado.seleccion.main);
}

function estado(marcado: string): EditorState {
  const { doc, seleccion } = leer(marcado);
  return EditorState.create({ doc, selection: EditorSelection.single(seleccion.from, seleccion.to) });
}

describe("alternarFormato", () => {
  it("negrita envuelve la selección", () => {
    expect(correr("hola [mundo]", (s) => alternarFormato(s, "negrita"))).toBe("hola **[mundo]**");
  });

  it("negrita quita las marcas cuando están fuera de la selección", () => {
    expect(correr("hola **[mundo]**", (s) => alternarFormato(s, "negrita"))).toBe("hola [mundo]");
  });

  it("negrita quita las marcas cuando están dentro de la selección", () => {
    expect(correr("hola [**mundo**]", (s) => alternarFormato(s, "negrita"))).toBe("hola [mundo]");
  });

  it("negrita en cursor vacío deja el cursor entre las marcas", () => {
    expect(correr("hola |", (s) => alternarFormato(s, "negrita"))).toBe("hola **|**");
  });

  it("cursiva envuelve la selección", () => {
    expect(correr("[a]", (s) => alternarFormato(s, "cursiva"))).toBe("*[a]*");
  });

  it("cursiva no confunde las marcas de negrita", () => {
    expect(correr("**[a]**", (s) => alternarFormato(s, "cursiva"))).toBe("***[a]***");
  });

  it("subrayado usa etiquetas u", () => {
    expect(correr("[a]", (s) => alternarFormato(s, "subrayado"))).toBe("<u>[a]</u>");
  });

  it("tachado envuelve con tildes dobles", () => {
    expect(correr("[a]", (s) => alternarFormato(s, "tachado"))).toBe("~~[a]~~");
  });

  it("código envuelve con acentos graves", () => {
    expect(correr("[a]", (s) => alternarFormato(s, "codigo"))).toBe("`[a]`");
  });

  it("aplica negrita a dos selecciones", () => {
    const doc = "uno dos tres";
    const seleccion = EditorSelection.create([EditorSelection.range(0, 3), EditorSelection.range(8, 12)]);
    const resultado = aplicar(doc, seleccion, (s) => alternarFormato(s, "negrita"));
    expect(resultado.doc).toBe("**uno** dos **tres**");
    expect(resultado.seleccion.ranges.map((r) => [r.from, r.to])).toEqual([
      [2, 5],
      [14, 18],
    ]);
  });
});

describe("fijarBloque", () => {
  it("titulo2 mueve el cursor con el texto", () => {
    expect(correr("ho|la", (s) => fijarBloque(s, "titulo2"))).toBe("## ho|la");
  });

  it("titulo1 reemplaza un título 3", () => {
    expect(correr("### a|", (s) => fijarBloque(s, "titulo1"))).toBe("# a|");
  });

  it("titulo2 sobre un título 2 lo alterna a párrafo", () => {
    expect(correr("## a|", (s) => fijarBloque(s, "titulo2"))).toBe("a|");
  });

  it("viñetas en tres líneas", () => {
    expect(correr("[a\nb\nc]", (s) => fijarBloque(s, "vinetas"))).toBe("[- a\n- b\n- c]");
  });

  it("viñetas respetan la línea vacía del medio", () => {
    expect(correr("[a\n\nc]", (s) => fijarBloque(s, "vinetas"))).toBe("[- a\n\n- c]");
  });

  it("numerada en dos líneas", () => {
    expect(correr("[a\nb]", (s) => fijarBloque(s, "numerada"))).toBe("[1. a\n2. b]");
  });

  it("numerada sobre viñetas reemplaza el prefijo", () => {
    expect(correr("[- a\n- b]", (s) => fijarBloque(s, "numerada"))).toBe("[1. a\n2. b]");
  });

  it("tareas agrega la casilla", () => {
    expect(correr("a|", (s) => fijarBloque(s, "tareas"))).toBe("- [ ] a|");
  });

  it("tareas sobre una tarea hecha la alterna a párrafo", () => {
    expect(correr("- \\[x\\] a|", (s) => fijarBloque(s, "tareas"))).toBe("a|");
  });

  it("cita en dos líneas", () => {
    expect(correr("[a\nb]", (s) => fijarBloque(s, "cita"))).toBe("[> a\n> b]");
  });

  it("párrafo quita todos los prefijos de bloque", () => {
    expect(correr("> ## a|", (s) => fijarBloque(s, "parrafo"))).toBe("a|");
  });

  it("aplica a dos selecciones en líneas distintas", () => {
    const seleccion = EditorSelection.create([EditorSelection.range(0, 1), EditorSelection.range(4, 5)]);
    const resultado = aplicar("a\nb\nc", seleccion, (s) => fijarBloque(s, "vinetas"));
    expect(resultado.doc).toBe("- a\nb\n- c");
    expect(resultado.seleccion.ranges.map((r) => [r.from, r.to])).toEqual([
      [0, 3],
      [6, 9],
    ]);
  });
});

describe("inserciones", () => {
  it("enlace con selección envuelve el texto y deja url seleccionado", () => {
    expect(correr("ver [docs]", (s) => insertarEnlace(s))).toBe("ver [docs]([url])");
  });

  it("enlace vacío inserta texto y deja texto seleccionado", () => {
    expect(correr("ver |", (s) => insertarEnlace(s))).toBe("ver [[texto]](url)");
  });

  it("bloque de código vacío deja el cursor en la línea del medio", () => {
    expect(correr("a\n|", (s) => insertarBloqueCodigo(s))).toBe("a\n```\n|\n```");
  });

  it("bloque de código envuelve la selección", () => {
    expect(correr("[x\ny]", (s) => insertarBloqueCodigo(s))).toBe("```\n[x\ny]\n```");
  });

  it("separador después del cursor", () => {
    expect(correr("a|", (s) => insertarSeparador(s))).toBe("a\n\n---\n|");
  });
});

describe("bloqueActivo", () => {
  it("reconoce el bloque de la línea del cursor", () => {
    expect(bloqueActivo(estado("## a|"))).toBe("titulo2");
    expect(bloqueActivo(estado("- \\[ \\] a|"))).toBe("tareas");
    expect(bloqueActivo(estado("3. a|"))).toBe("numerada");
    expect(bloqueActivo(estado("a|"))).toBe("parrafo");
  });
});

describe("formatosActivos", () => {
  it("negrita activa dentro de los asteriscos", () => {
    expect(formatosActivos(estado("**a [b] c**"))).toContain("negrita");
  });

  it("código activo con el cursor dentro de las comillas", () => {
    expect(formatosActivos(estado("`|x`"))).toContain("codigo");
  });

  it("no activa cursiva dentro de negrita", () => {
    expect(formatosActivos(estado("**a [b] c**"))).not.toContain("cursiva");
  });
});
