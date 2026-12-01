"use client";

import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  Bold,
  ChevronDown,
  Code,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  SquareCode,
  Strikethrough,
  Underline,
  type LucideIcon,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { aplicarOrden, ATAJOS, type OrdenFormato } from "../formato-editor";
import { type Bloque, bloqueActivo, type Formato, formatosActivos } from "../formato-md";

type Props = {
  vista: EditorView | null;
  estado: EditorState | null;
  soloLectura: boolean;
};

const PARRAFOS: readonly { orden: Bloque; etiqueta: string }[] = [
  { orden: "parrafo", etiqueta: "Texto normal" },
  { orden: "titulo1", etiqueta: "Título 1" },
  { orden: "titulo2", etiqueta: "Título 2" },
  { orden: "titulo3", etiqueta: "Título 3" },
];

type Herramienta = { orden: OrdenFormato; etiqueta: string; icono: LucideIcon; formato?: Formato; bloque?: Bloque };

const GRUPOS: readonly (readonly Herramienta[])[] = [
  [
    { orden: "negrita", etiqueta: "Negrita", icono: Bold, formato: "negrita" },
    { orden: "cursiva", etiqueta: "Cursiva", icono: Italic, formato: "cursiva" },
    { orden: "subrayado", etiqueta: "Subrayado", icono: Underline, formato: "subrayado" },
    { orden: "tachado", etiqueta: "Tachado", icono: Strikethrough, formato: "tachado" },
    { orden: "codigo", etiqueta: "Código", icono: Code, formato: "codigo" },
  ],
  [
    { orden: "vinetas", etiqueta: "Lista con viñetas", icono: List, bloque: "vinetas" },
    { orden: "numerada", etiqueta: "Lista numerada", icono: ListOrdered, bloque: "numerada" },
    { orden: "tareas", etiqueta: "Lista de tareas", icono: ListChecks, bloque: "tareas" },
    { orden: "cita", etiqueta: "Cita", icono: Quote, bloque: "cita" },
  ],
  [
    { orden: "enlace", etiqueta: "Enlace", icono: Link },
    { orden: "bloqueCodigo", etiqueta: "Bloque de código", icono: SquareCode },
    { orden: "separador", etiqueta: "Separador", icono: Minus },
  ],
];

const TOTAL = 1 + GRUPOS.reduce((suma, grupo) => suma + grupo.length, 0);

export function BarraFormato({ vista, estado, soloLectura }: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  const [foco, setFoco] = useState(0);
  const [mac, setMac] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);

  const deshabilitada = soloLectura || vista === null;
  const activos = estado ? formatosActivos(estado) : new Set<Formato>();
  const bloque: Bloque | null = estado ? bloqueActivo(estado) : null;

  function titulo(orden: OrdenFormato, etiqueta: string): string {
    const atajo = ATAJOS[orden];
    return atajo ? `${etiqueta} (${mac ? atajo.mac : atajo.pc})` : etiqueta;
  }

  function ejecutar(orden: OrdenFormato) {
    if (vista) aplicarOrden(vista, orden);
  }

  function alTeclear(evento: KeyboardEvent<HTMLDivElement>) {
    if (menuAbierto) return;
    const llaves = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!llaves.includes(evento.key)) return;
    const actual = (evento.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (!actual) return;
    evento.preventDefault();
    const indice = Number(actual.dataset.i);
    const destino =
      evento.key === "Home"
        ? 0
        : evento.key === "End"
          ? TOTAL - 1
          : (indice + (evento.key === "ArrowRight" ? 1 : -1) + TOTAL) % TOTAL;
    setFoco(destino);
    raiz.current?.querySelector<HTMLElement>(`[data-i="${destino}"]`)?.focus();
  }

  function alEnfocar(evento: React.FocusEvent<HTMLDivElement>) {
    const actual = (evento.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (actual) setFoco(Number(actual.dataset.i));
  }

  let indice = 0;
  return (
    <div
      ref={raiz}
      className="barra-formato"
      role="toolbar"
      aria-label="Formato"
      aria-disabled={deshabilitada || undefined}
      data-deshabilitada={deshabilitada || undefined}
      onKeyDown={alTeclear}
      onFocusCapture={alEnfocar}
    >
      <div className="barra-formato-grupo">
        <MenuParrafo
          indice={indice++}
          foco={foco}
          deshabilitada={deshabilitada}
          bloque={bloque}
          titulo={titulo}
          abierto={menuAbierto}
          alAbrir={setMenuAbierto}
          alElegir={(orden) => {
            setMenuAbierto(false);
            ejecutar(orden);
          }}
        />
      </div>
      {GRUPOS.map((grupo) => (
        <div key={grupo[0]?.orden} className="barra-formato-grupo">
          {grupo.map(({ orden, etiqueta, icono: Icono, formato, bloque: bloqueHerramienta }) => {
            const i = indice++;
            const presionado = formato
              ? activos.has(formato)
              : bloqueHerramienta
                ? bloque === bloqueHerramienta
                : undefined;
            return (
              <button
                key={orden}
                type="button"
                className="barra-formato-boton"
                data-i={i}
                tabIndex={foco === i ? 0 : -1}
                disabled={deshabilitada}
                aria-label={etiqueta}
                title={titulo(orden, etiqueta)}
                aria-pressed={presionado}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => ejecutar(orden)}
              >
                <Icono size={15} strokeWidth={1.75} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

type MenuParrafoProps = {
  indice: number;
  foco: number;
  deshabilitada: boolean;
  bloque: Bloque | null;
  titulo: (orden: OrdenFormato, etiqueta: string) => string;
  abierto: boolean;
  alAbrir: (abierto: boolean) => void;
  alElegir: (orden: Bloque) => void;
};

function MenuParrafo({ indice, foco, deshabilitada, bloque, titulo, abierto, alAbrir, alElegir }: MenuParrafoProps) {
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const listaId = useId();
  const [posicion, setPosicion] = useState<{ top: number; left: number } | null>(null);
  const actual = PARRAFOS.find((p) => p.orden === bloque)?.etiqueta ?? "Texto normal";

  useEffect(() => {
    if (!abierto) return;
    function alPresionar(evento: MouseEvent) {
      if (!raiz.current?.contains(evento.target as Node)) alAbrir(false);
    }
    function alTeclear(evento: globalThis.KeyboardEvent) {
      if (evento.key !== "Escape") return;
      alAbrir(false);
      boton.current?.focus();
    }
    function alDesplazar() {
      alAbrir(false);
    }
    const caja = boton.current?.getBoundingClientRect();
    if (caja) setPosicion({ top: caja.bottom + 4, left: caja.left });
    document.addEventListener("mousedown", alPresionar);
    document.addEventListener("keydown", alTeclear);
    window.addEventListener("scroll", alDesplazar, true);
    window.addEventListener("resize", alDesplazar);
    return () => {
      document.removeEventListener("mousedown", alPresionar);
      document.removeEventListener("keydown", alTeclear);
      window.removeEventListener("scroll", alDesplazar, true);
      window.removeEventListener("resize", alDesplazar);
    };
  }, [abierto, alAbrir]);

  return (
    <div ref={raiz} className="barra-formato-menu">
      <button
        ref={boton}
        type="button"
        className="barra-formato-parrafo"
        data-i={indice}
        tabIndex={foco === indice ? 0 : -1}
        disabled={deshabilitada}
        aria-haspopup="true"
        aria-expanded={abierto}
        aria-controls={listaId}
        aria-label={`Estilo de párrafo: ${actual}`}
        title="Estilo de párrafo"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => alAbrir(!abierto)}
      >
        <span>{actual}</span>
        <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {abierto && posicion ? (
        <div
          id={listaId}
          className="menu-mas-lista barra-formato-lista aparece"
          role="group"
          aria-label="Estilo de párrafo"
          style={posicion}
        >
          {PARRAFOS.map(({ orden, etiqueta }) => (
            <button
              key={orden}
              type="button"
              className="menu-mas-item"
              aria-pressed={bloque === orden}
              title={titulo(orden, etiqueta)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => alElegir(orden)}
            >
              <span>{etiqueta}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
