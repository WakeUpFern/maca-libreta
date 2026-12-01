import Markdown from "react-markdown";

export function VistaPrevia({ texto }: { texto: string }) {
  return (
    <div className="previa" data-testid="vista-previa">
      {texto.trim() === "" ? <p>La nota está vacía. Escribe en el editor para verla aquí.</p> : <Markdown>{texto}</Markdown>}
    </div>
  );
}
