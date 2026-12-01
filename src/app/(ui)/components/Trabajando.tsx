import { useId, useState } from "react";
import type { EstadoTurno } from "../useTurno";
import { EsperaProveedor } from "./EsperaProveedor";
import { Cronometro } from "./Cronometro";
import { Marca } from "./Marca";

type TrabajandoProps = { turno: EstadoTurno };

export function Trabajando({ turno }: TrabajandoProps) {
  const [verRazonamiento, setVerRazonamiento] = useState(false);
  const bloqueId = useId();
  const pensando = turno.razonamiento !== "" && turno.texto === "" && turno.pasos === 0;
  return (
    <div className="trabajando-bloque">
      <p className="trabajando" role="status" data-testid="trabajando">
        <Marca tamano={13} trabajando />
        <span>{pensando ? "Estoy pensando" : "Trabajando"}</span>
        {turno.inicio !== null ? <Cronometro inicio={turno.inicio} /> : null}
        {turno.pasos > 0 ? (
          <span className="cronometro">
            · {turno.pasos} {turno.pasos === 1 ? "paso" : "pasos"}
          </span>
        ) : null}
        {turno.esperaHasta !== null ? <EsperaProveedor hasta={turno.esperaHasta} /> : null}
      </p>
      {pensando ? (
        <>
          <button
            type="button"
            className="razonamiento-boton"
            aria-expanded={verRazonamiento}
            aria-controls={bloqueId}
            onClick={() => setVerRazonamiento((abierto) => !abierto)}
          >
            {verRazonamiento ? "Ocultar razonamiento" : "Ver razonamiento"}
          </button>
          {verRazonamiento ? (
            <div id={bloqueId} className="razonamiento" data-testid="razonamiento" tabIndex={0}>
              {turno.razonamiento}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
