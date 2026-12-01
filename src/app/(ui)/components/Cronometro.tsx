"use client";

import { useEffect, useState } from "react";

type CronometroProps = { inicio: number };

export function Cronometro({ inicio }: CronometroProps) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const temporizador = setInterval(() => setAhora(Date.now()), 100);
    return () => clearInterval(temporizador);
  }, []);
  return <span className="cronometro">{((ahora - inicio) / 1000).toFixed(1)} s</span>;
}
