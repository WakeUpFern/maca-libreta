import { type EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView, KeyBinding } from "@codemirror/view";
import {
  alternarFormato,
  alternarMarcatextos,
  colorear,
  fijarBloque,
  insertarBloqueCodigo,
  insertarEnlace,
  insertarSeparador,
  type Bloque,
  type Formato,
} from "./formato-md";
import type { TipoColor } from "./paleta-texto";

export type OrdenFormato = Formato | Bloque | "marcatextos" | "enlace" | "bloqueCodigo" | "separador";

/** Fija el color de letra o de marcatextos; `null` lo quita. */
export type OrdenColor = { tipo: TipoColor; color: string | null };

type Atajo = { tecla: string; pc: string; mac: string };

const ORDENES: Record<OrdenFormato, (estado: EditorState) => TransactionSpec> = {
  negrita: (e) => alternarFormato(e, "negrita"),
  cursiva: (e) => alternarFormato(e, "cursiva"),
  subrayado: (e) => alternarFormato(e, "subrayado"),
  tachado: (e) => alternarFormato(e, "tachado"),
  codigo: (e) => alternarFormato(e, "codigo"),
  marcatextos: alternarMarcatextos,
  parrafo: (e) => fijarBloque(e, "parrafo"),
  titulo1: (e) => fijarBloque(e, "titulo1"),
  titulo2: (e) => fijarBloque(e, "titulo2"),
  titulo3: (e) => fijarBloque(e, "titulo3"),
  vinetas: (e) => fijarBloque(e, "vinetas"),
  numerada: (e) => fijarBloque(e, "numerada"),
  tareas: (e) => fijarBloque(e, "tareas"),
  cita: (e) => fijarBloque(e, "cita"),
  enlace: insertarEnlace,
  bloqueCodigo: insertarBloqueCodigo,
  separador: insertarSeparador,
};

export const ATAJOS: Partial<Record<OrdenFormato, Atajo>> = {
  negrita: { tecla: "Mod-b", pc: "Ctrl+B", mac: "⌘B" },
  cursiva: { tecla: "Mod-i", pc: "Ctrl+I", mac: "⌘I" },
  subrayado: { tecla: "Mod-u", pc: "Ctrl+U", mac: "⌘U" },
  tachado: { tecla: "Mod-Shift-x", pc: "Ctrl+Shift+X", mac: "⌘⇧X" },
  marcatextos: { tecla: "Mod-Shift-h", pc: "Ctrl+Shift+H", mac: "⌘⇧H" },
  codigo: { tecla: "Mod-e", pc: "Ctrl+E", mac: "⌘E" },
  enlace: { tecla: "Mod-k", pc: "Ctrl+K", mac: "⌘K" },
  parrafo: { tecla: "Mod-Alt-0", pc: "Ctrl+Alt+0", mac: "⌘⌥0" },
  titulo1: { tecla: "Mod-Alt-1", pc: "Ctrl+Alt+1", mac: "⌘⌥1" },
  titulo2: { tecla: "Mod-Alt-2", pc: "Ctrl+Alt+2", mac: "⌘⌥2" },
  titulo3: { tecla: "Mod-Alt-3", pc: "Ctrl+Alt+3", mac: "⌘⌥3" },
  vinetas: { tecla: "Mod-Shift-8", pc: "Ctrl+Shift+8", mac: "⌘⇧8" },
  numerada: { tecla: "Mod-Shift-7", pc: "Ctrl+Shift+7", mac: "⌘⇧7" },
  tareas: { tecla: "Mod-Shift-9", pc: "Ctrl+Shift+9", mac: "⌘⇧9" },
  cita: { tecla: "Mod-Shift-.", pc: "Ctrl+Shift+.", mac: "⌘⇧." },
};

/** La transacción de una orden sobre la selección actual. */
export function transaccionDeOrden(estado: EditorState, orden: OrdenFormato | OrdenColor): TransactionSpec {
  return typeof orden === "string" ? ORDENES[orden](estado) : colorear(estado, orden.tipo, orden.color);
}

/** Aplica una orden de formato; no hace nada si el editor es de solo lectura. */
export function aplicarOrden(vista: EditorView, orden: OrdenFormato | OrdenColor): boolean {
  if (vista.state.readOnly) return true;
  vista.dispatch(transaccionDeOrden(vista.state, orden));
  vista.focus();
  return true;
}

export function atajosDeTeclado(): KeyBinding[] {
  return (Object.entries(ATAJOS) as [OrdenFormato, Atajo][]).map(([orden, { tecla }]) => ({
    key: tecla,
    run: (vista) => aplicarOrden(vista, orden),
    preventDefault: true,
  }));
}
