"use client";

import { useEffect, useRef } from "react";
import type { DibujoVista } from "../dibujos";
import { Lienzo, lienzoDe, type Registro } from "../lienzo-dibujo";

function DibujoSinLugar({ dibujo, registro }: { dibujo: DibujoVista; registro: Registro }) {
  const anfitrion = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lugar = anfitrion.current;
    if (!lugar) return;
    const existente = lugar.firstElementChild;
    const lienzo = existente instanceof HTMLElement ? lienzoDe(existente) : undefined;
    if (lienzo && lienzo.id === dibujo.id) lienzo.actualizar(dibujo);
    else lugar.replaceChildren(new Lienzo(registro, dibujo).raiz);
  }, [dibujo, registro]);

  return <div ref={anfitrion} />;
}

export function DibujosHuerfanos({ dibujos, registro }: { dibujos: readonly DibujoVista[]; registro: Registro }) {
  if (dibujos.length === 0) return null;
  return (
    <section className="dibujos-huerfanos" aria-labelledby="titulo-dibujos-huerfanos">
      <h3 id="titulo-dibujos-huerfanos" className="etiqueta-grupo">
        Dibujos sin lugar
      </h3>
      {dibujos.map((dibujo) => (
        <DibujoSinLugar key={dibujo.id} dibujo={dibujo} registro={registro} />
      ))}
    </section>
  );
}
