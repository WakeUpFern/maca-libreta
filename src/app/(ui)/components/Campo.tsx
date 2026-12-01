import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

type CampoProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "style" | "id"> & {
  etiqueta: string;
  ocultarEtiqueta?: boolean;
  ayuda?: string;
  error?: string | null;
};

type AreaCampoProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className" | "style" | "id"> & {
  etiqueta: string;
  ocultarEtiqueta?: boolean;
  ayuda?: string;
};

export function AreaCampo({ etiqueta, ocultarEtiqueta = false, ayuda, rows = 2, ...resto }: AreaCampoProps) {
  const id = useId();
  const ayudaId = `${id}-ayuda`;
  return (
    <div className="campo">
      <label htmlFor={id} className={ocultarEtiqueta ? "sr-only" : "campo-etiqueta"}>
        {etiqueta}
      </label>
      <textarea
        {...resto}
        id={id}
        rows={rows}
        className="campo-control campo-area"
        aria-describedby={ayuda ? ayudaId : undefined}
      />
      {ayuda ? (
        <span id={ayudaId} className="campo-ayuda">
          {ayuda}
        </span>
      ) : null}
    </div>
  );
}

export function Campo({ etiqueta, ocultarEtiqueta = false, ayuda, error, ...resto }: CampoProps) {
  const id = useId();
  const ayudaId = `${id}-ayuda`;
  const mensaje = error ?? ayuda;
  return (
    <div className="campo">
      <label htmlFor={id} className={ocultarEtiqueta ? "sr-only" : "campo-etiqueta"}>
        {etiqueta}
      </label>
      <input
        {...resto}
        id={id}
        className="campo-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={mensaje ? ayudaId : undefined}
      />
      {mensaje ? (
        <span id={ayudaId} className={error ? "campo-error" : "campo-ayuda"} role={error ? "alert" : undefined}>
          {mensaje}
        </span>
      ) : null}
    </div>
  );
}
