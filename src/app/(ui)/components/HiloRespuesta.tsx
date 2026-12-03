import { Etiqueta } from "./Etiqueta";

export type RespuestaMaca = { id: string; texto: string; error?: string };

/** Respuesta de Maca a un «Pídele a Maca» que no dejó comentarios: se ve como un hilo más. */
export function HiloRespuesta({ respuesta }: { respuesta: RespuestaMaca }) {
  return (
    <article className="hilo" data-testid="respuesta-maca">
      <div className="hilo-cuerpo">
        <p className="hilo-metadatos">
          <Etiqueta tono="neutro">Maca</Etiqueta>
        </p>
        {respuesta.texto !== "" ? <p className="hilo-texto">{respuesta.texto}</p> : null}
        {respuesta.error ? (
          <p className="mensaje-error" role="alert">
            {respuesta.error}
          </p>
        ) : null}
      </div>
    </article>
  );
}
