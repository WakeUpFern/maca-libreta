"use client";

import type { EditorView } from "@codemirror/view";
import {
  Baseline,
  Bold,
  ChevronDown,
  Code,
  Highlighter,
  Italic,
  Link,
  Strikethrough,
  Underline,
  type LucideIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { aplicarOrden, ATAJOS, type OrdenColor, type OrdenFormato } from "../formato-editor";
import { type Bloque, bloqueActivo, colorActivo, type Formato, formatosActivos } from "../formato-md";
import { colorDePaleta, PALETA, type TipoColor } from "../paleta-texto";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import type { SeleccionEditor } from "./Editor";

const ANCHO_MENU = 452;
const ALTO_MENU = 104;

type MenuSeleccionProps = {
  seleccion: SeleccionEditor;
  vista: EditorView;
  soloLectura: boolean;
  ocupado: boolean;
  alPedir: (mensaje: string, seleccion: SeleccionEditor) => void;
};

const TIPOS: readonly { bloque: Bloque; etiqueta: string }[] = [
  { bloque: "parrafo", etiqueta: "Texto normal" },
  { bloque: "titulo1", etiqueta: "Título 1" },
  { bloque: "titulo2", etiqueta: "Título 2" },
  { bloque: "titulo3", etiqueta: "Título 3" },
];

const ESTILOS: readonly { formato: Formato; etiqueta: string; icono: LucideIcon }[] = [
  { formato: "negrita", etiqueta: "Negrita", icono: Bold },
  { formato: "cursiva", etiqueta: "Cursiva", icono: Italic },
  { formato: "subrayado", etiqueta: "Subrayado", icono: Underline },
  { formato: "tachado", etiqueta: "Tachado", icono: Strikethrough },
];

type Panel = "tipo" | TipoColor | null;

export function MenuSeleccion({ seleccion, vista, soloLectura, ocupado, alPedir }: MenuSeleccionProps) {
  const [mensaje, setMensaje] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [mac, setMac] = useState(false);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);

  const estado = vista.state;
  const activos = formatosActivos(estado);
  const bloque = bloqueActivo(estado);
  const colores: Record<TipoColor, string | null> = {
    letra: colorActivo(estado, "letra"),
    fondo: colorActivo(estado, "fondo"),
  };

  const encima = seleccion.arriba > ALTO_MENU + 16;
  const posicion = encima ? { bottom: seleccion.alto - seleccion.arriba + 8 } : { top: seleccion.abajo + 8 };
  const izquierda = Math.max(8, Math.min(seleccion.izquierda, seleccion.ancho - ANCHO_MENU));

  function titulo(orden: OrdenFormato, etiqueta: string): string {
    const atajo = ATAJOS[orden];
    return atajo ? `${etiqueta} (${mac ? atajo.mac : atajo.pc})` : etiqueta;
  }

  function aplicar(orden: OrdenFormato | OrdenColor) {
    setPanel(null);
    aplicarOrden(vista, orden);
  }

  function alternarPanel(destino: Exclude<Panel, null>) {
    setPanel((actual) => (actual === destino ? null : destino));
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const texto = mensaje.trim();
    if (texto === "") return;
    alPedir(texto, seleccion);
  }

  const tipoActual = TIPOS.find((t) => t.bloque === bloque)?.etiqueta ?? "Texto normal";

  return (
    <div
      className="menu-seleccion"
      role="toolbar"
      aria-label="Acciones sobre el texto seleccionado"
      style={{ ...posicion, left: izquierda, maxWidth: seleccion.ancho - izquierda - 8 }}
      onMouseDown={(evento) => {
        if (!(evento.target instanceof Element && evento.target.closest("input"))) evento.preventDefault();
      }}
    >
      <div className="menu-formato" role="group" aria-label="Formato de la selección">
        <button
          type="button"
          className="menu-formato-tipo"
          disabled={soloLectura}
          aria-expanded={panel === "tipo"}
          aria-label={`Tipo de texto: ${tipoActual}`}
          title="Tipo de texto"
          onClick={() => alternarPanel("tipo")}
        >
          <span>{tipoActual}</span>
          <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <Separador />
        {ESTILOS.map(({ formato, etiqueta, icono }) => (
          <BotonFormato
            key={formato}
            etiqueta={etiqueta}
            titulo={titulo(formato, etiqueta)}
            icono={icono}
            presionado={activos.has(formato)}
            deshabilitado={soloLectura}
            alPulsar={() => aplicar(formato)}
          />
        ))}
        <Separador />
        <BotonFormato
          etiqueta="Marcatextos"
          titulo={titulo("marcatextos", "Marcatextos")}
          icono={Highlighter}
          presionado={colores.fondo !== null}
          deshabilitado={soloLectura}
          alPulsar={() => aplicar("marcatextos")}
          raya={colores.fondo}
        />
        <button
          type="button"
          className="menu-formato-boton menu-formato-mas"
          disabled={soloLectura}
          aria-expanded={panel === "fondo"}
          aria-label="Colores de marcatextos"
          title="Colores de marcatextos"
          onClick={() => alternarPanel("fondo")}
        >
          <ChevronDown size={13} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <BotonFormato
          etiqueta="Color"
          titulo="Color de letra"
          icono={Baseline}
          expandido={panel === "letra"}
          deshabilitado={soloLectura}
          alPulsar={() => alternarPanel("letra")}
          raya={colores.letra}
        />
        <Separador />
        <BotonFormato
          etiqueta="Enlace"
          titulo={titulo("enlace", "Enlace")}
          icono={Link}
          deshabilitado={soloLectura}
          alPulsar={() => aplicar("enlace")}
        />
        <BotonFormato
          etiqueta="Código"
          titulo={titulo("codigo", "Código")}
          icono={Code}
          presionado={activos.has("codigo")}
          deshabilitado={soloLectura}
          alPulsar={() => aplicar("codigo")}
        />
      </div>

      {panel === "tipo" ? (
        <div className="menu-formato-opciones" role="group" aria-label="Tipo de texto">
          {TIPOS.map((tipo) => (
            <button
              key={tipo.bloque}
              type="button"
              className={`menu-formato-opcion menu-formato-opcion-${tipo.bloque}`}
              aria-pressed={bloque === tipo.bloque}
              title={titulo(tipo.bloque, tipo.etiqueta)}
              onClick={() => aplicar(tipo.bloque)}
            >
              {tipo.etiqueta}
            </button>
          ))}
        </div>
      ) : null}
      {panel === "letra" || panel === "fondo" ? (
        <Paleta tipo={panel} actual={colores[panel]} alElegir={(color) => aplicar({ tipo: panel, color })} />
      ) : null}

      <form className="menu-seleccion-pregunta" onSubmit={enviar}>
        <Campo
          etiqueta="Pídele a Maca"
          ocultarEtiqueta
          value={mensaje}
          onChange={(evento) => setMensaje(evento.target.value)}
          placeholder="Pídele a Maca"
          autoComplete="off"
        />
        <Boton variante="solido" type="submit" disabled={ocupado || mensaje.trim() === ""}>
          Enviar
        </Boton>
      </form>
    </div>
  );
}

function Separador() {
  return <span className="menu-formato-separador" aria-hidden="true" />;
}

type BotonFormatoProps = {
  etiqueta: string;
  titulo: string;
  icono: LucideIcon;
  presionado?: boolean;
  expandido?: boolean;
  deshabilitado: boolean;
  alPulsar: () => void;
  raya?: string | null;
};

function BotonFormato({
  etiqueta,
  titulo,
  icono: Icono,
  presionado,
  expandido,
  deshabilitado,
  alPulsar,
  raya,
}: BotonFormatoProps) {
  return (
    <button
      type="button"
      className="menu-formato-boton"
      disabled={deshabilitado}
      aria-label={etiqueta}
      aria-pressed={presionado}
      aria-expanded={expandido}
      title={titulo}
      onClick={alPulsar}
    >
      <Icono size={15} strokeWidth={1.75} aria-hidden="true" />
      {raya ? <span className="menu-formato-raya" style={{ backgroundColor: raya }} aria-hidden="true" /> : null}
    </button>
  );
}

type PaletaProps = { tipo: TipoColor; actual: string | null; alElegir: (color: string | null) => void };

function Paleta({ tipo, actual, alElegir }: PaletaProps) {
  const nombre = tipo === "letra" ? "Color de letra" : "Color de marcatextos";
  return (
    <div className="menu-paleta" role="group" aria-label={nombre}>
      {PALETA.map((color) => {
        const valor = color[tipo];
        return (
          <button
            key={color.id}
            type="button"
            className="menu-paleta-color"
            aria-label={color.nombre}
            aria-pressed={actual !== null && colorDePaleta(tipo, actual)?.id === color.id}
            title={color.nombre}
            onClick={() => alElegir(valor)}
          >
            <span
              className="menu-paleta-muestra"
              style={tipo === "letra" ? { color: valor } : { backgroundColor: valor }}
              aria-hidden="true"
            >
              A
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className="menu-paleta-quitar"
        disabled={actual === null}
        onClick={() => alElegir(null)}
      >
        {tipo === "letra" ? "Sin color" : "Sin marcatextos"}
      </button>
    </div>
  );
}
