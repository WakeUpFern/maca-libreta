"use client";

import { useEffect, useState } from "react";
import { segundosRestantes } from "../../../lib/peticiones";

type EsperaProveedorProps = { hasta: number };

export function EsperaProveedor({ hasta }: EsperaProveedorProps) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const temporizador = setInterval(() => setAhora(Date.now()), 250);
    return () => clearInterval(temporizador);
  }, []);
  return (
    <span className="cronometro" data-testid="espera-proveedor">
      · El proveedor pidió esperar. Reintento en {segundosRestantes(hasta, ahora)} s.
    </span>
  );
}
