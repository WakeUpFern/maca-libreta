"use client";

import { useEffect, useRef } from "react";
import type { DibujoVista } from "../dibujos";
import { Lienzo, lienzoDe } from "../lienzo-dibujo";

function DibujoSinLugar({ dibujo }: { dibujo: DibujoVista }) {
  const anfitrion = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lugar = anfitrion.current;
    if (!lugar) return;
    const existente = lugar.firstElementChild;
    const lienzo = existente instanceof HTMLElement ? lienzoDe(existente) : undefined;
    if (lienzo && lienzo.id === dibujo.id) lienzo.actualizar(dibujo);
    else lugar.replaceChildren(new Lienzo(dibujo).raiz);
  }, [dibujo]);

  useEffect(() => {
    const lugar = anfitrion.current;
    return () => {
      const existente = lugar?.firstElementChild;
      if (existente instanceof HTMLElement) lienzoDe(existente)?.destruir();
    };
  }, []);

  return <div ref={anfitrion} />;
}

export function DibujosHuerfanos({ dibujos }: { dibujos: readonly DibujoVista[] }) {
  if (dibujos.length === 0) return null;
  return (
    <section className="dibujos-huerfanos" aria-labelledby="titulo-dibujos-huerfanos">
      <h3 id="titulo-dibujos-huerfanos" className="etiqueta-grupo">
        Dibujos sin lugar
      </h3>
      {dibujos.map((dibujo) => (
        <DibujoSinLugar key={dibujo.id} dibujo={dibujo} />
      ))}
    </section>
  );
}
