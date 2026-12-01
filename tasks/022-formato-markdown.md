# 022 — Comandos de formato Markdown

**Estado:** integrado (4ce226c)
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Funciones puras que aplican formato Markdown (negrita, cursiva, subrayado, tachado, código, títulos, listas, cita, enlace, bloque de código, separador) a un `EditorState` de CodeMirror, listas para que la barra del ticket 023 las use.

## Contexto

- `CLAUDE.md`, `docs/agents/worker-rules.md`
- `src/app/(ui)/subrayados.ts` (ejemplo de módulo de CodeMirror del proyecto)
- `tests/ui/comentarios.test.ts` (estilo de pruebas de la carpeta)
- Documentación de `@codemirror/state`: `EditorState.create`, `changeByRange`, `EditorSelection`.

## Interfaz exacta

Archivo nuevo `src/app/(ui)/formato-md.ts`. No importa React ni `EditorView`: todo opera sobre `EditorState` y devuelve un `TransactionSpec` que el llamador despacha.

```ts
import type { EditorState, TransactionSpec } from "@codemirror/state";

export type Formato = "negrita" | "cursiva" | "subrayado" | "tachado" | "codigo";
export type Bloque = "parrafo" | "titulo1" | "titulo2" | "titulo3" | "vinetas" | "numerada" | "tareas" | "cita";

export const MARCAS: Record<Formato, readonly [abre: string, cierra: string]>;
// negrita ["**","**"], cursiva ["*","*"], subrayado ["<u>","</u>"], tachado ["~~","~~"], codigo ["`","`"]

export function alternarFormato(state: EditorState, formato: Formato): TransactionSpec;
export function fijarBloque(state: EditorState, bloque: Bloque): TransactionSpec;
export function insertarEnlace(state: EditorState): TransactionSpec;
export function insertarBloqueCodigo(state: EditorState): TransactionSpec;
export function insertarSeparador(state: EditorState): TransactionSpec;
export function bloqueActivo(state: EditorState): Bloque;          // de la línea de la selección principal
export function formatosActivos(state: EditorState): ReadonlySet<Formato>; // para aria-pressed
```

Todas soportan varias selecciones (`changeByRange`) y devuelven `scrollIntoView: true` y `userEvent: "input.format"`.

### Reglas

`|` es el cursor y `[...]` la selección en la tabla. Cada fila es una prueba.

| Llamada | Antes | Después |
| --- | --- | --- |
| negrita | `hola [mundo]` | `hola **[mundo]**` |
| negrita (quitar, marcas fuera) | `hola **[mundo]**` | `hola [mundo]` |
| negrita (quitar, marcas dentro) | `hola [**mundo**]` | `hola [mundo]` |
| negrita, vacía | `hola |` | `hola **|**` |
| cursiva | `[a]` | `*[a]*` |
| cursiva no confunde negrita | `**[a]**` | `***[a]***` |
| subrayado | `[a]` | `<u>[a]</u>` |
| tachado | `[a]` | `~~[a]~~` |
| código | `[a]` | `` `[a]` `` |
| titulo2 | `ho|la` | `## ho|la` (el cursor se mueve con el texto) |
| titulo1 sobre título 3 | `### a|` | `# a|` |
| titulo2 sobre título 2 (alternar) | `## a|` | `a|` |
| vinetas en 3 líneas | `[a\nb\nc]` | `[- a\n- b\n- c]` |
| vinetas con línea vacía en medio | `[a\n\nc]` | `[- a\n\n- c]` |
| numerada | `[a\nb]` | `[1. a\n2. b]` |
| numerada sobre viñetas | `[- a\n- b]` | `[1. a\n2. b]` |
| tareas | `a|` | `- [ ] a|` |
| tareas sobre tarea hecha | `- [x] a|` | `a|` (alternar quita) |
| cita | `[a\nb]` | `[> a\n> b]` |
| parrafo | `> ## a|` | `a|` (quita todos los prefijos de bloque) |
| enlace con selección | `ver [docs]` | `ver [docs](url)` con `url` seleccionado |
| enlace vacío | `ver |` | `ver [texto](url)` con `texto` seleccionado |
| bloque de código, vacío | `a\n|` | `a\n```\n|\n```` |
| bloque de código con selección | `[x\ny]` | ` ```\n[x\ny]\n``` ` |
| separador | `a|` | `a\n\n---\n|` |
| bloqueActivo | `## a|` | `"titulo2"`; `- [ ] a` → `"tareas"`; `3. a` → `"numerada"`; `a` → `"parrafo"` |
| formatosActivos | `**a [b] c**` | contiene `"negrita"`; `` `x` `` con cursor dentro → contiene `"codigo"` |

Prefijos de bloque que se reconocen y se quitan antes de aplicar uno nuevo: `#{1,6} `, `> `, `- [ ] `, `- [x] `, `- `, `* `, `+ `, `\d+\. `. Un bloque aplicado sobre líneas que ya lo tienen todas lo alterna a párrafo (excepto `parrafo`).

## Criterios de aceptación

- `tests/ui/formato-md.test.ts` con una prueba por fila de la tabla, usando un helper `aplicar(doc, seleccion, fn)` que crea el `EditorState`, aplica `state.update(spec)` y devuelve `{ doc, seleccion }` para comparar texto y selección exactos.
- Una prueba con dos selecciones (`EditorSelection.create([...])`, `allowMultipleSelections`) para negrita y para viñetas.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Componentes, atajos de teclado y CSS (ticket 023). No toques `Editor.tsx` ni `globals.css`.
- Detección por árbol sintáctico de Lezer: basta con texto y regex sobre la línea y los caracteres alrededor de la selección.
- Dependencias nuevas.

## Reporte y revisión

- worker-haiku: ISSUES solo por el entorno (`note-view.test.ts` sin identidad de git), rama `task/022-formato-markdown` @ 98b9c5e; 31 pruebas nuevas.
- Líder: con `GIT_AUTHOR_*`/`GIT_COMMITTER_*` la suite completa pasa (326/326). Diff revisado contra la tabla. Aprobado. Supuestos del worker aceptados: líneas vacías sin prefijo en bloques multilínea; `\[`/`\]` en el helper de pruebas para corchetes literales.
