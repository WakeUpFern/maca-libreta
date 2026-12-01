import { ChevronRight, FileText, Folder } from "lucide-react";
import { useState } from "react";
import type { TreeNode } from "../tree";

type ArbolNotasProps = {
  nodos: readonly TreeNode[];
  seleccionada: string | null;
  alElegir: (path: string) => void;
};

export function ArbolNotas({ nodos, seleccionada, alElegir }: ArbolNotasProps) {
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
              {cerradas.has(nodo.path) ? null : renderNivel(nodo.children)}
            </li>
          ) : (
            <li key={nodo.path}>
              <button
                type="button"
                className="arbol-fila arbol-nota"
                aria-current={nodo.path === seleccionada ? "page" : undefined}
                title={nodo.path}
                onClick={() => alElegir(nodo.path)}
              >
                <FileText size={14} strokeWidth={1.75} aria-hidden="true" />
                <span className="arbol-fila-texto">{nodo.name}</span>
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
