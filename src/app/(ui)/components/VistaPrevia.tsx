import type { ComponentProps } from "react";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { ESTILOS_PERMITIDOS, estiloPermitido } from "../paleta-texto";

const ETIQUETAS_EXTRA = ["u", "mark", "span"];

const esquema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []).filter((nombre) => nombre !== "img" && !ETIQUETAS_EXTRA.includes(nombre)),
    ...ETIQUETAS_EXTRA,
  ],
  attributes: {
    ...defaultSchema.attributes,
    u: [],
    span: [["style", ...ESTILOS_PERMITIDOS.span]],
    mark: [["style", ...ESTILOS_PERMITIDOS.mark]],
  },
};

type Nodo = {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: Nodo[];
  data?: Record<string, unknown>;
};

/** Deja el `style` solo en `<span>` y `<mark>` y solo con un color de la paleta, en forma canónica. */
function rehypeEstilosDePaleta() {
  const visitar = (nodo: Nodo) => {
    const propiedades = nodo.properties;
    if (nodo.type === "element" && propiedades && "style" in propiedades) {
      const estilo = propiedades.style;
      const canonico = typeof estilo === "string" ? estiloPermitido(nodo.tagName ?? "", estilo) : null;
      if (canonico === null) delete propiedades.style;
      else propiedades.style = canonico;
    }
    nodo.children?.forEach(visitar);
  };
  return (arbol: Nodo) => visitar(arbol);
}

const MARCA = "==";

/** `==texto==` se muestra como `<mark>`, también si dentro hay otro formato. */
function remarkMarcatextos() {
  const visitar = (nodo: Nodo) => {
    if (nodo.type === "code" || nodo.type === "inlineCode" || nodo.type === "html") return;
    if (!nodo.children) return;
    nodo.children.forEach(visitar);
    nodo.children = envolverMarcas(nodo.children);
  };
  return (arbol: Nodo) => visitar(arbol);
}

function envolverMarcas(hijos: Nodo[]): Nodo[] {
  const piezas: (Nodo | typeof MARCA)[] = [];
  for (const hijo of hijos) {
    if (hijo.type !== "text" || !hijo.value?.includes(MARCA)) {
      piezas.push(hijo);
      continue;
    }
    hijo.value.split(MARCA).forEach((trozo, i) => {
      if (i > 0) piezas.push(MARCA);
      if (trozo !== "") piezas.push({ type: "text", value: trozo });
    });
  }
  if (!piezas.includes(MARCA)) return hijos;

  const resultado: Nodo[] = [];
  let abierta: Nodo[] | null = null;
  for (const pieza of piezas) {
    if (pieza === MARCA) {
      if (abierta === null) abierta = [];
      else {
        resultado.push(
          abierta.length > 0
            ? { type: "emphasis", data: { hName: "mark" }, children: abierta }
            : { type: "text", value: MARCA + MARCA },
        );
        abierta = null;
      }
    } else (abierta ?? resultado).push(pieza);
  }
  if (abierta !== null) resultado.push({ type: "text", value: MARCA }, ...abierta);
  return resultado;
}

const REMARK: NonNullable<ComponentProps<typeof Markdown>["remarkPlugins"]> = [remarkGfm, remarkMarcatextos];
const REHYPE: NonNullable<ComponentProps<typeof Markdown>["rehypePlugins"]> = [
  rehypeRaw,
  rehypeEstilosDePaleta,
  [rehypeSanitize, esquema],
];

/** Markdown con la lista blanca de la vista previa: el único renderizador para texto que no es de Maca. */
export function MarkdownSeguro({ texto }: { texto: string }) {
  return (
    <Markdown remarkPlugins={REMARK} rehypePlugins={REHYPE}>
      {texto}
    </Markdown>
  );
}

export function VistaPrevia({ texto }: { texto: string }) {
  return (
    <div className="previa" data-testid="vista-previa">
      {texto.trim() === "" ? (
        <p>La nota está vacía. Escribe en el editor para verla aquí.</p>
      ) : (
        <MarkdownSeguro texto={texto} />
      )}
    </div>
  );
}
