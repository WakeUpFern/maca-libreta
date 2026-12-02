import { readFileSync } from "node:fs";
import path from "node:path";
import { TurnAction } from "./events";

export type Comportamiento = {
  base: string;
  comentar: string;
  escribir: string;
  dibujo: string;
  instruccionesNota: string;
  consolidar: string;
  acciones: Record<string, string>;
};

// Los .md viven junto a este módulo en el código fuente. Se leen desde process.cwd()
// porque Next los copia a la imagen con outputFileTracingIncludes (ver next.config.mjs).
const CARPETA = path.join(process.cwd(), "src", "core", "agent", "comportamiento");

let cache: Comportamiento | undefined;

function leer(archivo: string): string {
  return readFileSync(path.join(CARPETA, archivo), "utf8").replace(/\n$/, "");
}

/** Texto de cada `## <accion>`, en orden. El texto va entre el encabezado y el siguiente, sin líneas vacías en los bordes. */
export function parseAcciones(md: string): Record<string, string> {
  const acciones: Record<string, string> = {};
  let actual: string | undefined;
  let lineas: string[] = [];
  const cerrar = () => {
    if (actual !== undefined) acciones[actual] = lineas.join("\n").replace(/^\n+|\n+$/g, "");
  };
  for (const linea of md.split("\n")) {
    const encabezado = /^## (.+)$/.exec(linea);
    if (encabezado?.[1] !== undefined) {
      cerrar();
      actual = encabezado[1].trim();
      lineas = [];
    } else if (actual !== undefined) {
      lineas.push(linea);
    }
  }
  cerrar();
  return acciones;
}

/** Lee los textos de comportamiento una vez y los cachea. Falla al arrancar si falta una acción o el hueco {perfil} de la base. */
export function cargarComportamiento(): Comportamiento {
  if (cache !== undefined) return cache;
  const acciones = parseAcciones(leer("acciones.md"));
  for (const nombre of TurnAction.options) {
    if (!(nombre in acciones)) throw new Error(`acciones.md no tiene la sección ## ${nombre}`);
  }
  const base = leer("base.md");
  if (!base.includes("{perfil}")) throw new Error("base.md no tiene el hueco {perfil}");
  cache = {
    base,
    comentar: leer("comentar.md"),
    escribir: leer("escribir.md"),
    dibujo: leer("dibujo.md"),
    instruccionesNota: leer("instrucciones-nota.md"),
    consolidar: leer("consolidar.md"),
    acciones,
  };
  return cache;
}
