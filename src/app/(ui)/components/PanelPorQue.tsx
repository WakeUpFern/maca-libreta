import { type DecisionLista, formatearHora, TEXTO_COMO } from "../proactividad";

type PanelPorQueProps = { decisiones: readonly DecisionLista[] };

/** Depuración plegable: las últimas decisiones del router sobre esta nota. */
export function PanelPorQue({ decisiones }: PanelPorQueProps) {
  return (
    <details className="panel-seccion por-que" data-testid="por-que">
      <summary className="etiqueta-grupo">¿Por qué?</summary>
      {decisiones.length === 0 ? (
        <p className="panel-seccion-texto">Aún no hay decisiones. Maca decide después de cada cambio que se guarda en el historial.</p>
      ) : (
        <ol className="por-que-lista" aria-label="Últimas decisiones de Maca">
          {decisiones.map((decision) => (
            <li key={decision.id} className="por-que-fila" data-intervino={decision.intervene}>
              <p className="por-que-cabecera">
                <time className="cronometro" dateTime={decision.at}>
                  {formatearHora(decision.at)}
                </time>
                <strong>{decision.intervene ? "Intervino" : "Calló"}</strong>
                <span>{TEXTO_COMO[decision.how]}</span>
                <span className="cronometro">confianza {Math.round(decision.confidence * 100)} %</span>
              </p>
              <p className="por-que-razon">{decision.reason}</p>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
