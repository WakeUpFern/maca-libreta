"use client";

import { defaultKeymap, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { minimalSetup } from "codemirror";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Subrayado } from "../comentarios";
import type { DibujoVista } from "../dibujos";
import { extensionDibujos, fijarDibujos } from "../dibujos-editor";
import { estiloMarkdown, extensionMarkdownLegible } from "../editor-markdown";
import { atajosDeTeclado } from "../formato-editor";
import type { Registro } from "../lienzo-dibujo";
import { extensionSubrayados, fijarSubrayados } from "../subrayados";
import { BarraFormato } from "./BarraFormato";

const MAX_SELECCION = 4000;
const externo = Annotation.define<boolean>();

export type SeleccionEditor = {
  texto: string;
  from: number;
  to: number;
  izquierda: number;
  arriba: number;
  abajo: number;
  ancho: number;
  alto: number;
};

type EditorProps = {
  inicial: string;
  /** Cambia cuando el texto se reemplaza desde fuera (recarga); recrea el editor con `inicial`. */
  version: number;
  alCambiar: (texto: string) => void;
  subrayados: readonly Subrayado[];
  dibujos: readonly DibujoVista[];
  registroDibujos: Registro;
  activo: string | null;
  soloLectura: boolean;
  /** Texto que reemplaza el contenido sin pasar por el autosave (vista en vivo de la IA). */
  reemplazo: string | null;
  /** Posición a la que desplazar la vista; `nonce` distingue peticiones repetidas. */
  irA: { from: number; nonce: number } | null;
  alClicSubrayado: (id: string) => void;
  menu: (seleccion: SeleccionEditor) => ReactNode;
};

export function Editor({
  inicial,
  version,
  alCambiar,
  subrayados,
  dibujos,
  registroDibujos,
  activo,
  soloLectura,
  reemplazo,
  irA,
  alClicSubrayado,
  menu,
}: EditorProps) {
  const marco = useRef<HTMLDivElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const vista = useRef<EditorView | null>(null);
  const lectura = useRef(new Compartment());
  const callbackCambio = useRef(alCambiar);
  callbackCambio.current = alCambiar;
  const callbackClic = useRef(alClicSubrayado);
  callbackClic.current = alClicSubrayado;
  const textoInicial = useRef(inicial);
  textoInicial.current = inicial;
  const antesDeVista = useRef<string | null>(null);
  const propios = useRef({ subrayados, dibujos, activo, soloLectura });
  propios.current = { subrayados, dibujos, activo, soloLectura };
  const registro = useRef(registroDibujos);
  registro.current = registroDibujos;
  const [seleccion, setSeleccion] = useState<SeleccionEditor | null>(null);
  const [vistaActual, setVistaActual] = useState<EditorView | null>(null);
  const [estadoActual, setEstadoActual] = useState<EditorState | null>(null);

  useEffect(() => {
    if (!contenedor.current) return;
    const nueva = new EditorView({
      parent: contenedor.current,
      state: EditorState.create({
        doc: textoInicial.current,
        extensions: [
          minimalSetup,
          Prec.high(keymap.of(atajosDeTeclado())),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(estiloMarkdown),
          extensionMarkdownLegible,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Texto de la nota", "aria-multiline": "true" }),
          lectura.current.of(EditorState.readOnly.of(propios.current.soloLectura)),
          extensionSubrayados((id) => callbackClic.current(id)),
          extensionDibujos(registro.current),
          EditorView.updateListener.of((cambio) => {
            if (cambio.docChanged && !cambio.transactions.some((t) => t.annotation(externo))) {
              callbackCambio.current(cambio.state.doc.toString());
            }
            if (cambio.selectionSet || cambio.docChanged) setEstadoActual(cambio.state);
            if (cambio.selectionSet || cambio.docChanged || cambio.geometryChanged) {
              setSeleccion(medirSeleccion(cambio.view, marco.current));
            }
          }),
          EditorView.domEventHandlers({
            scroll(_evento, v) {
              setSeleccion(medirSeleccion(v, marco.current));
              return false;
            },
          }),
        ],
      }),
    });
    vista.current = nueva;
    setVistaActual(nueva);
    setEstadoActual(nueva.state);
    antesDeVista.current = null;
    nueva.dispatch({
      effects: [
        fijarSubrayados.of({ items: propios.current.subrayados, activo: propios.current.activo }),
        fijarDibujos.of(propios.current.dibujos),
      ],
    });
    return () => {
      nueva.destroy();
      vista.current = null;
      setVistaActual(null);
      setEstadoActual(null);
    };
  }, [version]);

  useEffect(() => {
    vista.current?.dispatch({ effects: fijarSubrayados.of({ items: subrayados, activo }) });
  }, [subrayados, activo, version]);

  useEffect(() => {
    vista.current?.dispatch({ effects: fijarDibujos.of(dibujos) });
  }, [dibujos, version]);

  useEffect(() => {
    vista.current?.dispatch({ effects: lectura.current.reconfigure(EditorState.readOnly.of(soloLectura)) });
  }, [soloLectura, version]);

  useEffect(() => {
    const actual = vista.current;
    if (!actual) return;
    if (reemplazo === null) {
      const previo = antesDeVista.current;
      antesDeVista.current = null;
      if (previo === null || previo === actual.state.doc.toString()) return;
      actual.dispatch({ changes: { from: 0, to: actual.state.doc.length, insert: previo }, annotations: externo.of(true) });
      return;
    }
    if (reemplazo === actual.state.doc.toString()) return;
    antesDeVista.current ??= actual.state.doc.toString();
    actual.dispatch({ changes: { from: 0, to: actual.state.doc.length, insert: reemplazo }, annotations: externo.of(true) });
  }, [reemplazo]);

  useEffect(() => {
    const actual = vista.current;
    if (!actual || irA === null) return;
    const from = Math.min(irA.from, actual.state.doc.length);
    actual.dispatch({ effects: EditorView.scrollIntoView(from, { y: "center" }) });
  }, [irA]);

  return (
    <>
      <BarraFormato vista={vistaActual} estado={estadoActual} soloLectura={soloLectura} />
      <div ref={marco} className="editor-marco">
        <div ref={contenedor} className="editor" data-testid="editor" />
        {seleccion ? menu(seleccion) : null}
      </div>
    </>
  );
}

function medirSeleccion(vista: EditorView, marco: HTMLElement | null): SeleccionEditor | null {
  const { from, to, empty } = vista.state.selection.main;
  if (empty || !marco || to - from > MAX_SELECCION) return null;
  const inicio = vista.coordsAtPos(from);
  const fin = vista.coordsAtPos(to);
  if (!inicio || !fin) return null;
  const caja = marco.getBoundingClientRect();
  return {
    texto: vista.state.sliceDoc(from, to),
    from,
    to,
    izquierda: inicio.left - caja.left,
    arriba: inicio.top - caja.top,
    abajo: fin.bottom - caja.top,
    ancho: caja.width,
    alto: caja.height,
  };
}
