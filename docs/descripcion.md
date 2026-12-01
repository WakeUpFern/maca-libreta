# Maca Libreta — Descripción del proyecto

Nov 30, 2026 · @Fernando

## Visión

Una app de notas donde la IA piensa contigo sin adueñarse de lo que escribes. Tú escribes en markdown y la IA lee contigo: comenta párrafos, hace preguntas, cuestiona tu razonamiento, dibuja diagramas debajo del texto y, solo si se lo pides, edita la nota directamente.

Es una alternativa gratuita y open source a Riddled. La diferencia de fondo es que las notas son archivos `.md` en un repositorio git: cada cambio de la IA es un commit que puedes ver y revertir. Se usa con los modelos que ya tienes (Claude, otros proveedores o modelos locales).

Nombre: Maca Libreta. Viene de las libretas que regalaba Mácara, una cafetería para la que el equipo hizo el POS y la página web; las notas de esta app son la versión digital de esa libreta.

## Inspiración y diferenciadores

Tomamos de [Riddled](https://www.riddled.ai/) la idea de una IA que acompaña la escritura con preguntas, explicaciones y dibujos, y que no reescribe tus notas. Riddled es de paga; esta app es gratis y se paga solo el uso del modelo.

| Aspecto | Riddled | Esta app |
| --- | --- | --- |
| Precio | De paga ("Free to start") | Gratis, open source |
| Clientes | Web y voz | Web (MVP); modo para Emacs después |
| Almacenamiento | En su servicio | Archivos `.md` en un repo git propio |
| Ediciones de la IA | No reescribe | Comenta por defecto; edita solo si se pide, como commit revertible |
| Modelos | Los suyos | Claude, otros proveedores y modelos locales |
| Dibujos | Bocetos a tinta paso a paso | SVG de trazos animado, guardado junto a la nota |
| Personas expertas | Riddlers | Riddlers (mismo concepto) |
| Voz | Sí | Fuera del MVP |

## Principios de producto

1. **La nota es del usuario.** Por defecto la IA comenta y pregunta; no escribe en el texto si no se le pide.
2. **Todo es reversible.** Cada cambio de la IA es un commit propio que se puede ver como diff y revertir con un clic.
3. **Archivos planos.** Las notas son markdown legible fuera de la app; los comentarios y dibujos viven en archivos aparte, nunca mezclados en el `.md`.
4. **Local-first.** El repo de notas vive en la máquina del usuario o en un repo git que él controla. Sincronizar es hacer push.
5. **Agnóstico de modelo.** Ninguna función depende de un proveedor específico.
6. **Costo visible.** El usuario ve cuántos tokens gasta cada acción; nada consume tokens sin que él lo active.

## Funcionalidades

El MVP es solo web y cubre editar, comentar, dibujar y revertir. Todo lo demás viene después.

| Función | Qué hace | Fase |
| --- | --- | --- |
| Editor markdown | Lista de notas, crear, renombrar, borrar, editar con vista previa | MVP |
| Comentarios de la IA | La IA comenta párrafos; el texto comentado aparece subrayado | MVP |
| Responder comentarios | Hilo por comentario; el usuario contesta y la IA responde | MVP |
| Preguntar sobre una selección | Seleccionas texto y pides explicar, cuestionar o profundizar | MVP |
| Escritura directa | La IA edita la nota cuando se le pide; queda como commit | MVP |
| Historial y revertir | Ver commits de la nota, diff de cada uno, revertir | MVP |
| Dibujos | La IA dibuja un diagrama SVG debajo de un párrafo, animado trazo a trazo | MVP |
| Instrucciones por nota | Texto libre que cambia el comportamiento de la IA en esa nota ("sé brutal") | MVP |
| Selector de modelo | Elegir proveedor y modelo por nota o global | MVP |
| Riddlers | Personas expertas configurables que revisan el mismo pasaje | Después |
| Modo proactivo | La IA comenta sin que se le pida al terminar un párrafo | Después |
| Widgets interactivos | Quizzes, tablas, tarjetas con OpenUI, solo en web | Después |
| Cliente Emacs | Modo menor con overlays de subrayado y SVG inline | Después |
| Sync remoto | Push/pull a un remoto git desde la app | Después |
| Voz | Dictado y respuesta en voz | Después |

## Modelo de datos: notas en git

Las notas son archivos markdown en un repositorio git real; no se inventa un formato propio de diffs. Git da historial, diffs y revertir sin costo extra.

**Estructura del repo**

```
notas/
  ideas/app-de-notas.md
  ideas/app-de-notas.md.meta/
    comments.json      # comentarios anclados
    drawings/          # un .svg por dibujo
    settings.json      # instrucciones de la nota, modelo elegido
  .notes-app/config.json
```

**Cómo edita la IA.** Nunca reescribe el archivo completo. Usa operaciones ancladas, como la herramienta de edición de Claude Code:

- `replace(old_text, new_text)`: `old_text` debe aparecer exactamente una vez; si no, la operación falla y la IA reintenta con más contexto.
- `insert_after(anchor_text, new_text)` e `insert_before(...)`.
- `delete(old_text)`.

**Commits.** Cada turno de la IA que cambie algo produce un commit:

- Autor: el modelo, por ejemplo `claude-sonnet <ai@local>`; el usuario es el autor de sus propios cambios.
- Mensaje: resumen de una línea más el prompt que lo originó.
- Los cambios del usuario se guardan con autosave y se agrupan en un commit cada N segundos de inactividad o antes de cada turno de la IA, para que el diff de la IA siempre quede aislado.

**Revertir.** Revertir un turno de la IA es `git revert` de su commit. Si hay conflicto con ediciones posteriores del usuario, se muestra el diff y el usuario decide.

## Comentarios

Los comentarios viven en `comments.json`, junto a la nota, y se anclan por el texto citado, no por número de línea, para que sobrevivan a las ediciones.

**Ancla** (estilo TextQuoteSelector de W3C Web Annotation):

```json
{
  "id": "c_01",
  "anchor": { "exact": "texto comentado", "prefix": "32 caracteres antes", "suffix": "32 caracteres después" },
  "author": "claude-sonnet",
  "kind": "question | challenge | explanation | suggestion",
  "status": "open | resolved | orphaned",
  "thread": [ { "author": "...", "body": "...", "at": "ISO-8601" } ],
  "createdAt": "ISO-8601"
}
```

**Reanclaje.** Al cargar la nota se busca `exact`; si aparece varias veces, se desempata con `prefix` y `suffix`. Si ya no aparece, se intenta una coincidencia aproximada; si falla, el comentario pasa a `orphaned` y se muestra en el panel sin subrayado.

**Interfaz.**

- El texto comentado aparece subrayado; el color depende del tipo de comentario.
- Clic en el subrayado abre el hilo en un panel lateral.
- El usuario puede responder, resolver o pedir a la IA que aplique la sugerencia (eso genera un commit).
- Los comentarios resueltos se ocultan, pero se conservan en el JSON.

## Modos de la IA

Hay dos ejes independientes: **cómo opina** la IA (comentar o escribir) y **cuándo habla** (cuando se le pide o por iniciativa propia).

| Eje | Modo | Comportamiento | Default |
| --- | --- | --- | --- |
| Cómo opina | Comentar | Solo crea comentarios anclados; no toca el `.md` | Sí |
| Cómo opina | Escribir | Puede editar la nota con operaciones ancladas; cada turno es un commit | No |
| Cuándo habla | Cuando se le pide | Actúa solo con una acción del usuario (botón, atajo, pregunta) | Sí (MVP) |
| Cuándo habla | Piensa contigo | Revisa el párrafo al terminarlo y comenta si tiene algo valioso | Después del MVP |

**Acciones del usuario en el MVP:**

- "Revisar nota": la IA lee toda la nota y deja de 0 a N comentarios.
- Sobre una selección: "explica", "cuestiona", "profundiza", "dibuja", o pregunta libre.
- "Aplicar" en un comentario de sugerencia: la IA hace la edición (aunque la nota esté en modo comentar).
- Chat lateral de la nota para pedir ediciones directas cuando el modo es escribir.

**Disparadores del modo proactivo (después del MVP):** párrafo terminado más 3 a 5 segundos sin escribir, con límite de llamadas por minuto y un presupuesto de tokens por nota. La IA puede responder "nada que decir" sin crear comentario.

**Tono.** El prompt de sistema base pide hacer preguntas antes que dar respuestas, señalar huecos en el razonamiento y no repetir lo que ya dice la nota.

## Dibujos

La IA dibuja con una herramienta `draw` que recibe un SVG de solo trazos; la app lo anima trazo a trazo debajo del párrafo para imitar un boceto a tinta.

**Herramienta del agente:**

```ts
draw({
  anchor: { exact, prefix, suffix }, // párrafo bajo el que va el dibujo
  title: string,
  svg: string // viewBox fijo 0 0 640 H; solo path, line, polyline, circle, text
})
```

**Reglas del SVG:**

- Solo trazos (`stroke`), sin rellenos sólidos ni gradientes; colores por variable CSS para tema claro y oscuro.
- Sin `<script>`, `<foreignObject>`, enlaces ni recursos externos. El servidor sanitiza el SVG antes de guardarlo (por ejemplo con DOMPurify en modo SVG).
- Etiquetas con `<text>` legibles a 13 px.

**Animación.** Cada trazo se anima con `stroke-dasharray` y `stroke-dashoffset` en el orden en que aparece en el SVG; durante el streaming se dibuja cada elemento conforme llega.

**Guardado.** Cada dibujo se guarda como `drawings/<id>.svg` y se referencia en `comments.json` o en un índice de dibujos con su ancla; el `.md` queda limpio. Es diffeable y se ve en cualquier visor.

**A futuro: OpenUI.** Para contenido estructurado e interactivo (quizzes, tablas comparativas, tarjetas de Riddlers) se puede agregar [OpenUI](https://github.com/thesysdev/openui), un framework MIT de UI generativa con integración para Vercel AI SDK. Solo funciona en web; no entra al MVP.

## Instrucciones por nota y Riddlers

**Instrucciones por nota (MVP).** Cada nota tiene un campo de texto libre en `settings.json` que se agrega al prompt de sistema: "hazme un quiz antes del viernes", "sé brutal", "esto es un ensayo para un profesor de filosofía".

**Riddlers (después del MVP).** Son personas expertas definidas por el usuario, cada una con nombre, rol y prompt propio (ingeniero staff, editor, inversionista, profesor). Se guardan en `.notes-app/riddlers/<nombre>.md` para que sean versionables y compartibles.

- El usuario elige uno o varios Riddlers para revisar una selección o la nota completa.
- Cada comentario muestra qué Riddler lo hizo.
- Técnicamente son el mismo agente con otro prompt de sistema; no requieren infraestructura extra.

## Arquitectura y stack

Un servidor local en Node concentra el agente, git y los comentarios; la web (y después Emacs) solo muestra y manda acciones. Así no se duplica lógica entre clientes.

&#91;embedded content: arquitectura · 2 clientes, 3 servicios, 2 dependencias\]

Las líneas punteadas son posteriores al MVP. El servidor necesita disco persistente, así que el MVP corre en local o en Docker, no en funciones serverless.

| Capa | Elección | Por qué |
| --- | --- | --- |
| Framework | Next.js (App Router) con rutas API | Web y servidor en un repo; streaming integrado |
| IA | Vercel AI SDK (`streamText` + herramientas con Zod) | Un solo código para todos los proveedores |
| Editor | CodeMirror 6 | Decoraciones para subrayar rangos sin tocar el texto |
| Git | `simple-git` (git del sistema) o `isomorphic-git` | Commits, diff, revert desde Node |
| Diff en la interfaz | `diff` (jsdiff) o vista de diff de CodeMirror | Mostrar cada commit de la IA |
| Sanitizado SVG | DOMPurify (perfil SVG) | Bloquear scripts y eventos en dibujos |
| Estilos | Tailwind CSS | Rápido de iterar |
| Pruebas | Vitest | Anclaje y operaciones de edición |

**Herramientas del agente:** `read_note`, `comment`, `reply_comment`, `replace`, `insert_after`, `insert_before`, `delete`, `draw`. En modo comentar solo se exponen `read_note`, `comment`, `reply_comment` y `draw`; las de edición no existen para el modelo.

## Modelos y autenticación

La capa común es el Vercel AI SDK; cada proveedor entra como un *provider* intercambiable y el resto de la app no sabe cuál está en uso.

| Proveedor | Cómo se conecta | Notas |
| --- | --- | --- |
| Claude con suscripción Pro/Max | Claude Agent SDK, vía un provider de AI SDK que lo envuelva | Única vía permitida para usar la suscripción en apps de terceros; consume un crédito mensual aparte (US$20 en Pro) a tarifa de API |
| Claude, OpenAI, Gemini con API key | Providers oficiales de AI SDK | Pago por uso; la key se guarda local, nunca en el repo de notas |
| OpenRouter | Provider compatible con OpenAI | Acceso a muchos modelos con una sola key |
| Modelos locales (Qwen, etc.) | Ollama o cualquier servidor compatible con OpenAI | Sin costo por token; calidad de herramientas variable |

**Restricción importante.** Anthropic prohíbe que una app de terceros use el login OAuth de Free/Pro/Max para mandar peticiones a nombre del usuario. La app **no** debe implementar "iniciar sesión con Claude" por OAuth propio. Para usar la suscripción se usa el Claude Agent SDK, que desde mayo de 2026 cobra ese uso contra el crédito mensual del Agent SDK ([VentureBeat](https://venturebeat.com/ai/anthropic-reinstates-openclaw-and-third-party-agent-usage-on-claude-subscriptions-with-a-catch/)). Verificar la política vigente antes de publicar.

**Requisitos para cualquier modelo:** soporte de *tool calling* y streaming. Las herramientas del agente (ver Arquitectura) son las mismas para todos los proveedores.

## Alcance del MVP (solo web)

El MVP es una app web de un solo usuario que corre en local o en un servidor propio, con un repo de notas en disco.

**Dentro:**

- Lista de notas (carpetas simples), crear, renombrar, borrar.
- Editor markdown con vista previa.
- Acción "Revisar nota" y acciones sobre selección (explica, cuestiona, profundiza, dibuja, pregunta libre).
- Comentarios anclados con subrayado, hilo de respuestas, resolver y aplicar sugerencia.
- Modo comentar y modo escribir por nota.
- Commit por turno de la IA; historial con diff y revertir.
- Herramienta `draw` con SVG animado.
- Instrucciones por nota.
- Selector de modelo con al menos dos proveedores: uno en la nube y Ollama local.
- Contador de tokens por acción.

**Fuera:**

- Cliente Emacs.
- Modo proactivo "piensa contigo".
- Riddlers.
- OpenUI y widgets interactivos.
- Voz.
- Multiusuario, cuentas y colaboración en tiempo real.
- Sync remoto desde la interfaz (el usuario puede hacer push a mano).
- App móvil.

## Criterios de aceptación del MVP

- [ ] Al crear una nota se genera un `.md` en el repo y un commit del usuario.
- [ ] "Revisar nota" en modo comentar crea comentarios y no cambia ni un byte del `.md` (verificable con `git status`).
- [ ] Cada comentario aparece subrayado sobre el texto exacto que cita y abre su hilo al hacer clic.
- [ ] Si el usuario edita una frase comentada sin borrarla toda, el comentario sigue anclado; si la borra, pasa a huérfano y se ve en el panel.
- [ ] Una edición de la IA en modo escribir produce exactamente un commit con autor de IA y solo las líneas cambiadas en el diff.
- [ ] Revertir ese commit deja la nota como estaba antes del turno, sin perder ediciones posteriores del usuario en otras partes.
- [ ] Una operación `replace` cuyo texto no aparece o aparece dos veces falla sin tocar el archivo.
- [ ] "Dibuja" sobre una selección muestra un SVG animado trazo a trazo y lo guarda en `drawings/`.
- [ ] Un SVG con `<script>` o `onload` se sanitiza antes de guardarse y mostrarse.
- [ ] El mismo flujo funciona cambiando de un modelo en la nube a uno local de Ollama sin tocar código.
- [ ] Las API keys no aparecen en el repo de notas ni en los logs.

## Preguntas abiertas

- [ ] Confirmar con el dueño de Mácara que se puede usar el nombre, y que Maca Libreta esté libre en GitHub, npm y algún dominio.
- [ ] ¿Dónde corre el MVP: solo local (`pnpm dev`), Docker en un VPS o ambos? Vercel serverless no tiene disco persistente para el repo.
- [ ] ¿Un repo por usuario con todas sus notas, o un repo por carpeta de notas?
- [ ] ¿El modo escribir edita directo o propone cambios que el usuario acepta, como sugerencias en Google Docs?
- [ ] ¿Qué provider de AI SDK para el Claude Agent SDK se usa, y sigue mantenido?
- [ ] Licencia del proyecto (MIT o AGPL).
- [ ] ¿Cómo se ve? Definir dirección visual antes de construir la interfaz.

## Instrucciones para el agente

Este documento es la fuente de verdad del proyecto. Trabaja en dos fases y espera aprobación entre ellas.

1. **Hoja de especificaciones.** A partir de este documento escribe `SPEC.md` con:
   - Modelo de datos con tipos TypeScript (nota, comentario, dibujo, settings, config).
   - API del servidor: endpoints, payloads y eventos de streaming.
   - Definición exacta de las herramientas del agente (`comment`, `replace`, `insert_after`, `insert_before`, `delete`, `draw`, `read_note`) con sus esquemas Zod.
   - Prompts de sistema base para modo comentar y modo escribir.
   - Flujo de commits y de reanclaje de comentarios, con casos borde.
   - Plan de pruebas que cubra cada criterio de aceptación.
   - Lista de decisiones tomadas para cada pregunta abierta, marcadas como supuestos.
2. **MVP web.** Implementa solo el alcance "Dentro" del MVP. Respeta los principios de producto, sobre todo: el modo comentar nunca modifica el `.md`.

**Reglas:**

- Si algo de este documento es ambiguo, elige la opción más simple, anótala como supuesto en `SPEC.md` y sigue.
- No implementes OAuth de Claude propio (ver Modelos y autenticación).
- Escribe pruebas para el anclaje de comentarios y las operaciones de edición antes que la interfaz; son el núcleo del producto.
- Mantén la lógica del agente y de git en el servidor, separada de la interfaz, para que el cliente Emacs pueda reutilizarla después.
