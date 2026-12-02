import { Brain, ChevronRight, FilePlus, FileText, Folder, ScrollText } from "lucide-react";
import { useState } from "react";
import type { TreeNode } from "../tree";

type ArbolNotasProps = {
  nodos: readonly TreeNode[];
  seleccionada: string | null;
  alElegir: (path: string) => void;
  alCrearContexto: (carpeta: string) => void;
  alVerMemoria: (carpeta: string) => void;
};

export function ArbolNotas({ nodos, seleccionada, alElegir, alCrearContexto, alVerMemoria }: ArbolNotasProps) {
  const [cerradas, setCerradas] = useState<ReadonlySet<string>>(new Set());

  const alternar = (path: string) =>
    setCerradas((actual) => {
      const siguiente = new Set(actual);
      if (!siguiente.delete(path)) siguiente.add(path);
      return siguiente;
    });

  function renderNivel(nivel: readonly TreeNode[]) {
    return (
      <ul>
        {nivel.map((nodo) =>
          nodo.kind === "folder" ? (
            <li key={nodo.path}>
              <div className="arbol-carpeta-fila">
                <button
                  type="button"
                  className="arbol-fila arbol-carpeta"
                  aria-expanded={!cerradas.has(nodo.path)}
                  onClick={() => alternar(nodo.path)}
                >
                  <ChevronRight
                    className="carpeta-flecha"
                    data-abierta={!cerradas.has(nodo.path)}
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <Folder size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span className="arbol-fila-texto">{nodo.name}</span>
                </button>
                <span className="arbol-acciones">
                  {nodo.children.some((hijo) => hijo.kind === "note" && hijo.contexto) ? null : (
                    <button
                      type="button"
                      className="arbol-accion"
                      aria-label={`Crear contexto de la carpeta ${nodo.name}`}
                      title="Crear contexto de la carpeta"
                      onClick={() => alCrearContexto(nodo.path)}
                    >
                      <FilePlus size={14} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="arbol-accion"
                    aria-label={`Lo que Maca recuerda en ${nodo.name}`}
                    title="Lo que Maca recuerda"
                    onClick={() => alVerMemoria(nodo.path)}
                  >
                    <Brain size={14} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </span>
              </div>
              {cerradas.has(nodo.path) ? null : renderNivel(nodo.children)}
            </li>
          ) : (
            <li key={nodo.path}>
              <button
                type="button"
                className={`arbol-fila arbol-nota${nodo.contexto ? " arbol-contexto" : ""}`}
                aria-current={nodo.path === seleccionada ? "page" : undefined}
                title={nodo.path}
                onClick={() => alElegir(nodo.path)}
              >
                {nodo.contexto ? (
                  <ScrollText size={14} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span className="arbol-fila-texto">{nodo.contexto ? "Contexto de la carpeta" : nodo.name}</span>
              </button>
            </li>
          ),
        )}
      </ul>
    );
  }

  return (
    <nav aria-label="Notas" className="arbol">
      {renderNivel(nodos)}
    </nav>
  );
}
