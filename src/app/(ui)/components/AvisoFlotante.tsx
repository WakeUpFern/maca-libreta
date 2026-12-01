import { Check, CircleAlert } from "lucide-react";
import { useEffect } from "react";

export type Aviso = { texto: string; tipo: "listo" | "error" };

type AvisoFlotanteProps = {
  aviso: Aviso | null;
  alCerrar: () => void;
};

const DURACION_MS = 5000;

export function AvisoFlotante({ aviso, alCerrar }: AvisoFlotanteProps) {
  useEffect(() => {
    if (!aviso) return;
    const temporizador = setTimeout(alCerrar, DURACION_MS);
    return () => clearTimeout(temporizador);
  }, [aviso, alCerrar]);

  if (!aviso) return null;
  const Icono = aviso.tipo === "listo" ? Check : CircleAlert;
  return (
    <div className="aviso" role="status" aria-live="polite">
      <Icono
        className={`aviso-icono ${aviso.tipo === "listo" ? "aviso-listo" : "aviso-error"}`}
        size={16}
        strokeWidth={2}
        aria-hidden="true"
      />
      <span>{aviso.texto}</span>
    </div>
  );
}
