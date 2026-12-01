export type TipoLineaDiff = "cabecera" | "hunk" | "anade" | "quita" | "contexto";

export type LineaDiff = { tipo: TipoLineaDiff; texto: string };

export function parsearPatch(patch: string): LineaDiff[] {
  let enHunk = false;
  return patch.replace(/\n$/, "").split("\n").map((texto): LineaDiff => {
    if (texto.startsWith("diff ")) {
      enHunk = false;
      return { tipo: "cabecera", texto };
    }
    if (texto.startsWith("@@")) {
      enHunk = true;
      return { tipo: "hunk", texto };
    }
    if (enHunk && texto.startsWith("+")) return { tipo: "anade", texto };
    if (enHunk && texto.startsWith("-")) return { tipo: "quita", texto };
    if (enHunk && (texto.startsWith(" ") || texto === "")) return { tipo: "contexto", texto };
    return { tipo: "cabecera", texto };
  });
}

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

const relativo = new Intl.RelativeTimeFormat("es", { numeric: "auto", style: "short" });

export function fechaRelativa(iso: string, ahora: number = Date.now()): string {
  const momento = new Date(iso).getTime();
  const diferencia = ahora - momento;
  if (Number.isNaN(momento)) return "";
  if (diferencia < MINUTO) return "justo ahora";
  if (diferencia < HORA) return relativo.format(-Math.floor(diferencia / MINUTO), "minute");
  if (diferencia < DIA) return relativo.format(-Math.floor(diferencia / HORA), "hour");
  if (diferencia < 7 * DIA) return relativo.format(-Math.floor(diferencia / DIA), "day");
  return new Date(momento).toLocaleDateString("es", { day: "numeric", month: "short" });
}
