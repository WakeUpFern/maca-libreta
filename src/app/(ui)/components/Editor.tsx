"use client";

import { defaultKeymap, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { minimalSetup } from "codemirror";
import { useEffect, useRef } from "react";

const estiloMarkdown = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "800", letterSpacing: "-0.01em" },
  { tag: tags.strong, fontWeight: "800" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.link, color: "var(--maca-acento-texto)" },
  { tag: tags.url, color: "var(--maca-acento-texto)" },
  { tag: tags.monospace, fontFamily: "var(--maca-mono)", fontSize: "12.5px" },
  { tag: tags.quote, color: "var(--maca-tinta-2)" },
  { tag: tags.processingInstruction, color: "var(--maca-tinta-3)" },
]);

type EditorProps = {
  inicial: string;
  alCambiar: (texto: string) => void;
};

export function Editor({ inicial, alCambiar }: EditorProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const callback = useRef(alCambiar);
  callback.current = alCambiar;

  useEffect(() => {
    if (!contenedor.current) return;
    const vista = new EditorView({
      parent: contenedor.current,
      state: EditorState.create({
        doc: inicial,
        extensions: [
          minimalSetup,
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdown(),
          syntaxHighlighting(estiloMarkdown),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Texto de la nota", "aria-multiline": "true" }),
          EditorView.updateListener.of((cambio) => {
            if (cambio.docChanged) callback.current(cambio.state.doc.toString());
          }),
        ],
      }),
    });
    return () => vista.destroy();
  }, [inicial]);

  return <div ref={contenedor} className="editor" data-testid="editor" />;
}
