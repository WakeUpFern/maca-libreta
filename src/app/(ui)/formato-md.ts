import {
  EditorSelection,
  type EditorState,
  type Line,
  type SelectionRange,
  type TransactionSpec,
} from "@codemirror/state";
import { aperturaColor, cierreColor, FONDO_MARCATEXTOS, type TipoColor } from "./paleta-texto";

export type Formato = "negrita" | "cursiva" | "subrayado" | "tachado" | "codigo";
export type Bloque = "parrafo" | "titulo1" | "titulo2" | "titulo3" | "vinetas" | "numerada" | "tareas" | "cita";

export const MARCAS: Record<Formato, readonly [abre: string, cierra: string]> = {
  negrita: ["**", "**"],
  cursiva: ["*", "*"],
  subrayado: ["<u>", "</u>"],
  tachado: ["~~", "~~"],
  codigo: ["`", "`"],
};

const FORMATOS = Object.keys(MARCAS) as Formato[];
const CONTEXTO = 3;

const PREFIJOS: readonly RegExp[] = [/^#{1,6} /, /^> /, /^- \[[ xX]\] /, /^[-*+] /, /^\d+\. /];

const BUSQUEDA: Record<Formato, RegExp> = {
  negrita: /\*\*(?<c>.+?)\*\*/dg,
  cursiva: /(?<!\*)\*(?!\*)(?<c>.+?)(?<!\*)\*(?!\*)/dg,
  subrayado: /<u>(?<c>.*?)<\/u>/dg,
  tachado: /~~(?<c>.+?)~~/dg,
  codigo: /`(?<c>[^`]+)`/dg,
};

const BUSQUEDA_COLOR: Record<TipoColor, readonly RegExp[]> = {
  letra: [/<span style="color:(?<color>#[0-9a-fA-F]{6})">(?<c>.*?)<\/span>/dg],
  fondo: [/==(?<c>[^=](?:.*?[^=])?)==/dg, /<mark style="background-color:(?<color>#[0-9a-fA-F]{6})">(?<c>.*?)<\/mark>/dg],
};

/** Un tramo con formato dentro de una línea, en posiciones del documento. */
type Tramo = { inicio: number; fin: number; desde: number; hasta: number; color: string | null };

function tramosDeLinea(linea: Line, patrones: readonly RegExp[]): Tramo[] {
  const tramos: Tramo[] = [];
  for (const patron of patrones) {
    for (const coincidencia of linea.text.matchAll(patron)) {
      const contenido = coincidencia.indices?.groups?.c;
      if (!contenido) continue;
      const inicio = linea.from + coincidencia.index;
      tramos.push({
        inicio,
        fin: inicio + coincidencia[0].length,
        desde: linea.from + contenido[0],
        hasta: linea.from + contenido[1],
        color: coincidencia.groups?.color?.toLowerCase() ?? null,
      });
    }
  }
  return tramos;
}

/** El tramo que contiene la selección: con cursor, dentro del contenido; con selección, sin salirse de sus marcas. */
function tramoQueEncierra(state: EditorState, from: number, to: number, patrones: readonly RegExp[]): Tramo | null {
  const linea = state.doc.lineAt(from);
  if (to > linea.to) return null;
  const vacia = from === to;
  return (
    tramosDeLinea(linea, patrones).find((t) =>
      vacia
        ? t.desde <= from && from <= t.hasta
        : t.inicio <= from && to <= t.fin && from < t.hasta && to > t.desde,
    ) ?? null
  );
}

function sinTramos(texto: string, patrones: readonly RegExp[]): string {
  return patrones.reduce((resultado, patron) => resultado.replace(patron, "$<c>"), texto);
}

type Envoltura = { abre: string; cierra: string };

/**
 * Reparte un tramo con formato alrededor de la selección: lo que queda fuera conserva su envoltura
 * y lo seleccionado toma `nueva` (o queda sin formato). Nunca anida dos envolturas del mismo tipo.
 */
function partirTramo(
  state: EditorState,
  tramo: Tramo,
  from: number,
  to: number,
  vieja: Envoltura,
  nueva: Envoltura | null,
): Reemplazo {
  const desde = Math.min(Math.max(from, tramo.desde), tramo.hasta);
  const hasta = Math.min(Math.max(to, tramo.desde), tramo.hasta);
  const izquierda = state.sliceDoc(tramo.desde, desde);
  const medio = state.sliceDoc(desde, hasta);
  const derecha = state.sliceDoc(hasta, tramo.hasta);
  const envolver = (texto: string, e: Envoltura) => (texto === "" ? "" : e.abre + texto + e.cierra);
  const antes = envolver(izquierda, vieja) + (nueva ? nueva.abre : "");
  const despues = (nueva ? nueva.cierra : "") + envolver(derecha, vieja);
  const ancla = tramo.inicio + antes.length;
  return { desde: tramo.inicio, hasta: tramo.fin, insertar: antes + medio + despues, ancla, cabeza: ancla + medio.length };
}

function envolverSeleccion(
  state: EditorState,
  from: number,
  to: number,
  patrones: readonly RegExp[],
  nueva: Envoltura | null,
): Reemplazo {
  const texto = sinTramos(state.sliceDoc(from, to), patrones);
  const abre = nueva?.abre ?? "";
  const cierra = nueva?.cierra ?? "";
  const ancla = from + abre.length;
  return { desde: from, hasta: to, insertar: abre + texto + cierra, ancla, cabeza: ancla + texto.length };
}

/** Un cambio sobre un rango. `ancla` y `cabeza` son posiciones en el documento ya cambiado. */
type Reemplazo = { desde: number; hasta: number; insertar: string; ancla: number; cabeza: number };

function transaccion(state: EditorState, fn: (rango: SelectionRange) => Reemplazo): TransactionSpec {
  return {
    ...state.changeByRange((rango) => {
      const r = fn(rango);
      return {
        changes: { from: r.desde, to: r.hasta, insert: r.insertar },
        range: EditorSelection.range(r.ancla, r.cabeza),
      };
    }),
    scrollIntoView: true,
    userEvent: "input.format",
  };
}

function inicioDeLinea(state: EditorState, pos: number): boolean {
  return pos === 0 || state.sliceDoc(pos - 1, pos) === "\n";
}

function finDeLinea(state: EditorState, pos: number): boolean {
  return pos === state.doc.length || state.sliceDoc(pos, pos + 1) === "\n";
}

function rodeado(antes: string, despues: string, abre: string, cierra: string): boolean {
  if (!antes.endsWith(abre) || !despues.startsWith(cierra)) return false;
  if (abre === "*") return !antes.endsWith("**") && !despues.startsWith("**");
  return true;
}

export function alternarFormato(state: EditorState, formato: Formato): TransactionSpec {
  const [abre, cierra] = MARCAS[formato];
  const patrones = [BUSQUEDA[formato]];
  return transaccion(state, ({ from, to }) => {
    const tramo = tramoQueEncierra(state, from, to, patrones);
    if (tramo) return partirTramo(state, tramo, from, to, { abre, cierra }, null);

    const texto = state.sliceDoc(from, to);
    const antes = state.sliceDoc(Math.max(0, from - CONTEXTO), from);
    const despues = state.sliceDoc(to, Math.min(state.doc.length, to + CONTEXTO));

    if (rodeado(antes, despues, abre, cierra)) {
      const inicio = from - abre.length;
      return { desde: inicio, hasta: to + cierra.length, insertar: texto, ancla: inicio, cabeza: inicio + texto.length };
    }

    const conMarcasDentro =
      texto.length >= abre.length + cierra.length &&
      texto.startsWith(abre) &&
      texto.endsWith(cierra) &&
      !(abre === "*" && texto.startsWith("**"));
    if (conMarcasDentro) {
      const sinMarcas = texto.slice(abre.length, texto.length - cierra.length);
      return { desde: from, hasta: to, insertar: sinMarcas, ancla: from, cabeza: from + sinMarcas.length };
    }

    return envolverSeleccion(state, from, to, patrones, { abre, cierra });
  });
}

function envolturaDeColor(tipo: TipoColor, color: string | null): Envoltura | null {
  if (color === null) return null;
  if (tipo === "fondo" && color.toLowerCase() === FONDO_MARCATEXTOS) return { abre: "==", cierra: "==" };
  return { abre: aperturaColor(tipo, color), cierra: cierreColor(tipo) };
}

/**
 * Fija el color de letra o de marcatextos de la selección; `null` lo quita. Aplicar un color sobre
 * un tramo que ya tiene otro lo reemplaza: nunca anida.
 */
export function colorear(state: EditorState, tipo: TipoColor, color: string | null): TransactionSpec {
  const patrones = BUSQUEDA_COLOR[tipo];
  const nueva = envolturaDeColor(tipo, color);
  return transaccion(state, ({ from, to }) => {
    const tramo = tramoQueEncierra(state, from, to, patrones);
    if (tramo) {
      const vieja = envolturaDeColor(tipo, tramo.color ?? FONDO_MARCATEXTOS);
      if (vieja) return partirTramo(state, tramo, from, to, vieja, nueva);
    }
    return envolverSeleccion(state, from, to, patrones, nueva);
  });
}

/** El color del tramo que contiene la selección principal, o `null`. */
export function colorActivo(state: EditorState, tipo: TipoColor): string | null {
  const { from, to } = state.selection.main;
  const tramo = tramoQueEncierra(state, from, to, BUSQUEDA_COLOR[tipo]);
  if (!tramo) return null;
  return tramo.color ?? FONDO_MARCATEXTOS;
}

/** Ctrl+Shift+H: marcatextos amarillo, o lo quita si la selección ya está marcada. */
export function alternarMarcatextos(state: EditorState): TransactionSpec {
  return colorear(state, "fondo", colorActivo(state, "fondo") === null ? FONDO_MARCATEXTOS : null);
}

function quitarPrefijos(texto: string): { contenido: string; longitud: number } {
  let contenido = texto;
  for (;;) {
    const prefijo = PREFIJOS.map((re) => re.exec(contenido)?.[0]).find((p) => p !== undefined);
    if (prefijo === undefined) break;
    contenido = contenido.slice(prefijo.length);
  }
  return { contenido, longitud: texto.length - contenido.length };
}

function bloqueDeLinea(texto: string): Bloque {
  const titulo = /^(#{1,6}) /.exec(texto);
  if (titulo) {
    const nivel = titulo[1]?.length ?? 0;
    return nivel <= 3 ? (`titulo${nivel}` as Bloque) : "parrafo";
  }
  if (/^- \[[ xX]\] /.test(texto)) return "tareas";
  if (/^[-*+] /.test(texto)) return "vinetas";
  if (/^\d+\. /.test(texto)) return "numerada";
  if (/^> /.test(texto)) return "cita";
  return "parrafo";
}

function prefijoDeBloque(bloque: Bloque, numero: number): string {
  switch (bloque) {
    case "titulo1":
      return "# ";
    case "titulo2":
      return "## ";
    case "titulo3":
      return "### ";
    case "vinetas":
      return "- ";
    case "numerada":
      return `${numero}. `;
    case "tareas":
      return "- [ ] ";
    case "cita":
      return "> ";
    case "parrafo":
      return "";
  }
}

type LineaNueva = { linea: Line; quitados: number; prefijo: string; nuevo: string };

function reemplazoDeBloque(state: EditorState, rango: SelectionRange, bloque: Bloque): Reemplazo {
  const { doc } = state;
  const primera = doc.lineAt(rango.from);
  let ultima = doc.lineAt(rango.to);
  if (rango.to > rango.from && ultima.from === rango.to) ultima = doc.line(ultima.number - 1);

  const lineas: Line[] = [];
  for (let n = primera.number; n <= ultima.number; n++) lineas.push(doc.line(n));
  const multilinea = lineas.length > 1;
  const noVacias = lineas.filter((linea) => linea.length > 0);
  const alternar =
    bloque !== "parrafo" && noVacias.length > 0 && noVacias.every((linea) => bloqueDeLinea(linea.text) === bloque);
  const destino: Bloque = alternar ? "parrafo" : bloque;

  let numero = 0;
  const nuevas: LineaNueva[] = lineas.map((linea) => {
    if (multilinea && linea.length === 0) return { linea, quitados: 0, prefijo: "", nuevo: "" };
    const { longitud } = quitarPrefijos(linea.text);
    if (destino === "numerada") numero += 1;
    const prefijo = prefijoDeBloque(destino, numero);
    return { linea, quitados: longitud, prefijo, nuevo: prefijo + linea.text.slice(longitud) };
  });

  const inicios: number[] = [];
  let cursor = primera.from;
  for (const n of nuevas) {
    inicios.push(cursor);
    cursor += n.nuevo.length + 1;
  }
  const finNuevo = cursor - 1;

  const mapa = (pos: number): number => {
    if (pos >= ultima.to) return finNuevo + (pos - ultima.to);
    const i = nuevas.findIndex((n) => pos <= n.linea.to);
    const n = nuevas[i];
    const inicio = inicios[i];
    if (!n || inicio === undefined) return pos;
    const k = pos - n.linea.from;
    if (k === 0) return inicio;
    return inicio + Math.max(0, k - n.quitados) + n.prefijo.length;
  };

  return {
    desde: primera.from,
    hasta: ultima.to,
    insertar: nuevas.map((n) => n.nuevo).join("\n"),
    ancla: mapa(rango.anchor),
    cabeza: mapa(rango.head),
  };
}

export function fijarBloque(state: EditorState, bloque: Bloque): TransactionSpec {
  return transaccion(state, (rango) => reemplazoDeBloque(state, rango, bloque));
}

export function insertarEnlace(state: EditorState): TransactionSpec {
  return transaccion(state, ({ from, to }) => {
    const texto = state.sliceDoc(from, to);
    if (texto.length === 0) {
      return { desde: from, hasta: to, insertar: "[texto](url)", ancla: from + 1, cabeza: from + 1 + "texto".length };
    }
    const inicioUrl = from + texto.length + 3;
    return {
      desde: from,
      hasta: to,
      insertar: `[${texto}](url)`,
      ancla: inicioUrl,
      cabeza: inicioUrl + "url".length,
    };
  });
}

export function insertarBloqueCodigo(state: EditorState): TransactionSpec {
  return transaccion(state, ({ from, to }) => {
    const texto = state.sliceDoc(from, to);
    const antes = inicioDeLinea(state, from) ? "" : "\n";
    const despues = finDeLinea(state, to) ? "" : "\n";
    const inicio = from + antes.length + "```\n".length;
    return {
      desde: from,
      hasta: to,
      insertar: `${antes}\`\`\`\n${texto}\n\`\`\`${despues}`,
      ancla: inicio,
      cabeza: inicio + texto.length,
    };
  });
}

export function insertarSeparador(state: EditorState): TransactionSpec {
  return transaccion(state, ({ from, to }) => {
    const antes = inicioDeLinea(state, from) ? "" : "\n";
    const despues = finDeLinea(state, to) ? "" : "\n";
    const posicion = from + antes.length + "\n---\n".length;
    return { desde: from, hasta: to, insertar: `${antes}\n---\n${despues}`, ancla: posicion, cabeza: posicion };
  });
}

export function bloqueActivo(state: EditorState): Bloque {
  return bloqueDeLinea(state.doc.lineAt(state.selection.main.from).text);
}

export function formatosActivos(state: EditorState): ReadonlySet<Formato> {
  const seleccion = state.selection.main;
  const linea = state.doc.lineAt(seleccion.from);
  const activos = new Set<Formato>();
  for (const formato of FORMATOS) {
    const dentro = tramosDeLinea(linea, [BUSQUEDA[formato]]).some(
      (t) => seleccion.from >= t.desde && seleccion.to <= t.hasta,
    );
    if (dentro) activos.add(formato);
  }
  return activos;
}
