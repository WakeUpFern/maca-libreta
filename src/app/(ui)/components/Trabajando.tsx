import type { EstadoTurno } from "../useTurno";
import { Cronometro } from "./Cronometro";
import { Marca } from "./Marca";

type TrabajandoProps = { turno: EstadoTurno };

export function Trabajando({ turno }: TrabajandoProps) {
  return (
    <p className="trabajando" role="status" data-testid="trabajando">
      <Marca tamano={13} trabajando />
      <span>Trabajando</span>
      {turno.inicio !== null ? <Cronometro inicio={turno.inicio} /> : null}
      {turno.pasos > 0 ? (
        <span className="cronometro">
          · {turno.pasos} {turno.pasos === 1 ? "paso" : "pasos"}
        </span>
      ) : null}
    </p>
  );
}
