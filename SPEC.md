# Maca Libreta — SPEC.md

Especificación técnica del MVP web. Deriva de `docs/descripcion.md` (fuente de verdad del producto). Si el código contradice este archivo, gana este archivo o se actualiza aquí primero (ver `CLAUDE.md`).

Estado: **aprobado (fase 1).** Las decisiones de la sección 1 marcadas como *confirmado* las tomó Fernando el 2026-12-01; las demás siguen siendo supuestos.

Decisiones del 2026-12-04: S33 (lienzo HTML y markdown), S34 (Haiku como portero) y S35 (editor visual). Se implementan en los tickets 060–062; hasta que se integren, el código puede seguir como antes.

## Índice

1. [Supuestos y decisiones](#1-supuestos-y-decisiones)
2. [Arquitectura del código](#2-arquitectura-del-código)
3. [Repo de notas en disco](#3-repo-de-notas-en-disco)
4. [Modelo de datos](#4-modelo-de-datos)
5. [API del servidor](#5-api-del-servidor)
6. [Eventos de streaming](#6-eventos-de-streaming)
7. [Herramientas del agente](#7-herramientas-del-agente)
8. [Prompts de sistema](#8-prompts-de-sistema)
9. [Flujo de commits](#9-flujo-de-commits)
10. [Anclaje y reanclaje de comentarios](#10-anclaje-y-reanclaje-de-comentarios)
11. [Dibujos y sanitizado de SVG](#11-dibujos-y-sanitizado-de-svg)
12. [Proveedores de modelos y autenticación](#12-proveedores-de-modelos-y-autenticación)
13. [Seguridad y secretos](#13-seguridad-y-secretos)
14. [Plan de pruebas](#14-plan-de-pruebas)
15. [Plan de tickets para la fase 2](#15-plan-de-tickets-para-la-fase-2)
16. [Router del buddy](#16-router-del-buddy)
17. [MCP externo](#17-mcp-externo)

---

## 1. Supuestos y decisiones

Cada pregunta abierta de la descripción tiene aquí una decisión. Todas son **supuestos**: se pueden cambiar antes de la fase 2 sin costo; después, cambiarlas requiere actualizar esta sección primero.

| # | Pregunta | Decisión (supuesto) | Por qué |
| --- | --- | --- | --- |
| S1 | ¿Dónde corre el MVP? | **Confirmado (2026-12-03): en el host.** La forma principal de correr Maca es `pnpm build && pnpm start` (o `pnpm dev`) en la máquina del usuario, escuchando solo en `127.0.0.1`. Así el motor Claude Code (§12.7) usa directo el binario `claude` y la sesión del usuario. `Dockerfile` y `docker-compose.yml` se conservan como opción secundaria para quien use solo proveedores HTTP u Ollama; con Docker el motor `claude-code` no está disponible. | Cambió de Docker a host al elegir Claude Code como motor: montar `~/.claude` en un contenedor complica la instalación y expone la sesión. Antes: Docker por preferencia de Fernando (2026-12-01). |
| S2 | ¿Un repo por usuario o por carpeta? | **Confirmado: modelo de vault como Obsidian.** El usuario elige una carpeta (el *vault*) y esa carpeta es un repo git con todas sus notas. Una instancia del servidor sirve un vault a la vez, fijado con `MACA_VAULT_DIR` (en Docker, el volumen montado en `/vault`). Si la carpeta no es repo, el servidor hace `git init` y un commit inicial. Cambiar de vault desde la interfaz queda para después. | Un solo historial, un solo lock, un solo remoto por vault. |
| S3 | ¿Maca edita directo o propone? | **Confirmado: edita directo, solo cuando la persona lo pide.** Los turnos que pueden editar (`ask`, `reply`, `apply`, §7.3) hacen un commit revertible con un clic. | Git ya da revisión y reversa. |
| S4 | Proveedores | **Confirmado (2026-12-03): motor intercambiable, Claude Code como motor principal.** Maca es una herramienta personal y open source, no un SaaS: quien la clona la instala en su máquina y usa el agente o modelo que ya paga. El motor por defecto es **Claude Code a través del Claude Agent SDK**, con la sesión que cada persona ya tiene iniciada en su Claude Code (Maca nunca ve ni guarda credenciales). Los proveedores **compatible con OpenAI** (NIM, DeepSeek, Qwen, OpenRouter, etc.), **Ollama** y Anthropic con API key siguen como alternativas en la misma capa. Detalle en [12.7](#127-motor-claude-code). | El costo marginal es cero para quien ya paga una suscripción, y nadie depende de un servidor de Maca. Un motor intercambiable deja que cada quien use lo que tenga. |
| S5 | Licencia | **Confirmado: MIT.** | Decisión de Fernando. |
| S6 | Dirección visual | **Confirmado: guía de diseño de FEBAcode** (`docs/diseno/guia-febacode.md`): Manrope, tinta azul marino, un acento del logo, esquinas de 14 px, base neutra. Los tokens de la guía se vuelven variables CSS `--maca-*`. | Decisión de Fernando. |
| S7 | Nombre "Maca Libreta" | Se usa como nombre de trabajo. La confirmación con el dueño de Mácara y la disponibilidad en GitHub, npm y dominio siguen **abiertas** y las resuelve Fernando. | Depende de una persona fuera del proyecto. |
| S8 | Suscripciones de IA sin créditos de API | Ver [12.3](#123-suscripciones). La suscripción de Claude se usa solo a través de Claude Code y el Agent SDK, con el login propio de Claude Code. Maca no implementa OAuth. | Es la vía que Anthropic ofrece para agentes locales; Maca no toca el token. |
| S9 | Concurrencia | Un solo usuario y **un turno de IA a la vez por repo** (mutex en el servidor). | MVP de un usuario. |
| S10 | Autosave | El cliente guarda el texto con debounce de 800 ms; el servidor agrupa en un commit tras **30 s** sin guardados o antes de cada turno de IA. | Valores de la descripción ("cada N segundos"); N configurable. |
| S11 | Durante un turno de IA | Un turno que puede editar (`ask`, `reply`, `apply`) deja el editor de esa nota de solo lectura hasta `turn.end`. Un turno `think` no toca el `.md`, así que el usuario puede seguir escribiendo. | Sin carrera sobre el texto en los turnos que no editan. |
| S12 | Atomicidad de un turno | Las ediciones y comentarios de un turno se aplican a una **copia en memoria**. Solo al terminar bien se escriben a disco y se hace el commit. Un turno abortado o con error no deja nada. | Un turno = un commit o nada. |
| S13 | Conflicto al revertir | Si `git revert` choca, se aborta (`git revert --abort`), se responde 409 con el diff y el usuario edita a mano. Sin editor de conflictos en el MVP. | Lo más simple que cumple "el usuario decide". |
| S14 | Dibujos | Se indexan en `drawings.json` dentro de `.meta/`, separado de `comments.json`. | Separa dos conceptos con ciclos de vida distintos. |
| S15 | Contador de tokens | Se muestran tokens de entrada/salida por turno con los datos de `usage` del AI SDK. Sin conversión a dinero en el MVP. | Los precios cambian y dependen del proveedor. |
| S16 | Carpetas | Rutas relativas con `/`, solo `.md`. Se crean carpetas implícitamente al crear una nota. Sin carpetas vacías. | Git no versiona carpetas vacías. |
| S17 | Ruta de notas en la API | Se pasa como query `?path=` en lugar de segmentos de URL. | Evita problemas de codificación con espacios y acentos. |
| S27 | Config inicial con Claude Code | Si `config.json` no existe y `claude` está en el `PATH`, se crean los proveedores `claude-code` (id `claude`) y `ollama`, con `defaultModel` `claude/claude-sonnet-5-5`. Sin `claude`, solo `ollama`. Un `config.json` existente no se migra (§12.7.1). | El buddy despierta seguido: Sonnet gasta menos cuota que Opus. Se cambia en Ajustes. |
| S32 | ¿Maca comenta sola? | **Confirmado (2026-12-03): Maca siempre lee; el modelo decide si comenta; solo escribe cuando la persona lo pide.** No hay modos por nota. El turno `think` (solo lo lanza el buddy) usa las herramientas de comentar y nunca cambia el texto; `ask` y `reply` pueden editar; `apply` edita siempre (§7.3). Sin router, el buddy corre `think` y el modelo decide. Ajusta S3 y S11 y reemplaza S21 y S26 (buddy apagado por defecto y enfriamiento en config). | Un ajuste por nota duplicaba lo que ya decide cada turno. Con el límite en las herramientas (§7.3), el invariante no depende de un ajuste. |
| S33 | ¿Qué es un dibujo? | **Decidido (2026-12-04, Fernando): el lienzo funciona como HTML y lector de markdown, sin reglas de dibujo.** Claude crea sus propios assets con la herramienta `canvas` (§7.2): HTML interactivo o markdown, sin guía de estilo, tamaño ni cantidad de elementos. El HTML corre dentro del iframe aislado de §11.3 y nunca entra al DOM de Maca. Reemplaza la herramienta `draw`, la guía de dibujo (`dibujo.md`, §8) y la revisión de composición de `svg-layout` (§11.1b) para lo nuevo; `how: dibujar` del buddy significa crear un lienzo. Los SVG ya guardados siguen leyéndose y mostrándose sanitizados (§11). S14 sigue vigente: el índice sigue en `drawings.json`. A futuro: live coding y que la persona dibuje para que Claude lea lo que ve. | Fernando prefiere que Claude cree sus propios assets a seguir una guía de estilo. Sin reglas de estilo, el lienzo no necesita chequeos de diseño. |
| S34 | ¿Quién decide si Maca interviene? | **Decidido (2026-12-04, Fernando): Haiku es el portero por defecto (§16).** Tras una pausa de escritura, decide si Maca interviene, cómo y con qué modelo: Sonnet por defecto; Opus solo si `router.maxModel` es `"opus"` (la persona lo activa en Ajustes con advertencia) y la tarea lo amerita. Sus decisiones son el dataset para entrenar a Laya después. Cambia el default de `kind` de §4 y §16 (antes `off`). Sin router, el buddy sigue como en S32. | Haiku cuesta poca cuota y decide en segundos; Sonnet es el piso de calidad de la respuesta. Sus decisiones alimentan el router propio de Laya. |
| S35 | ¿Cómo se edita el formato? | **Decidido (2026-12-04, Fernando): editor visual con markdown enriquecido, sin barra fija.** Se queda CodeMirror y el `.md` sigue siendo el texto del editor, así que offsets y anclajes no cambian. Vista en vivo: los marcadores se ocultan fuera de su línea o tramo. Sintaxis en §2 («Editor visual»). Al seleccionar texto aparece un menú con el formato, como en Word. Reemplaza la barra de formato (ticket 023, §15). Los atajos Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+Shift+X y Ctrl+Shift+H se quedan. | El formato se aplica a la selección y la barra fija sobra. Enriquecer el markdown evita un formato propio que no se lea en texto plano. |

## 2. Arquitectura del código

Un solo paquete Next.js (App Router). La lógica de notas, git, anclaje y agente vive en `src/core/`, que **no importa** nada de Next ni de React, para que el futuro cliente Emacs la reutilice vía la API HTTP.

```
src/
  core/                    # TypeScript puro; sin next/*, react/*
    schemas.ts             # Zod de todo lo que cruza una frontera
    note-path.ts           # validación pura de rutas (apta para el cliente)
    paths.ts               # resolución en disco: realpath, symlinks
    anchoring.ts           # crear y resolver anclas (sección 10)
    edit-ops.ts            # replace / insert_after / insert_before / delete
    notes-repo.ts          # fs + git (simple-git), mutex, commits
    comments-store.ts      # leer/escribir comments.json
    drawings-store.ts      # leer/escribir drawings.json y .svg
    svg-sanitize.ts        # DOMPurify perfil SVG + allowlist propia
    providers.ts           # registro de proveedores (AI SDK)
    agent/
      tools.ts             # definiciones de herramientas (sección 7)
      prompts.ts           # prompts de sistema (sección 8)
      turn.ts              # ejecuta un turno y emite eventos (sección 6)
      events.ts            # esquemas Zod de los eventos; sin dependencias del AI SDK, para el cliente
  app/
    api/...                # handlers delgados: validan con Zod y llaman a core
  server/                  # contexto (vault, config), HTTP, SSE, modelo simulado de pruebas
    (ui)/...               # páginas y componentes
  lib/                     # utilidades del cliente
tests/
  core/                    # Vitest, núcleo
  api/                     # Vitest, handlers con repos temporales
  e2e/                     # Playwright, criterios de interfaz
```

**Dependencias previstas:** `next`, `react`, `ai` (Vercel AI SDK) y sus providers (`@ai-sdk/openai-compatible` para Ollama y cualquier API compatible con OpenAI, `@ai-sdk/anthropic` opcional), `zod`, `simple-git`, `@codemirror/*`, `diff`, `isomorphic-dompurify`, `tailwindcss`, `vitest`, `@playwright/test`. Las versiones se fijan en `package.json` al iniciar la fase 2 con la estable de ese momento.

**Interfaz:** fuentes Manrope y DM Mono como paquetes `@fontsource` (la guía de FEBAcode pide no depender de un servicio externo), iconos `lucide-react`, componentes en `src/app/(ui)/components/` con los nombres de la guía. E2E con `@playwright/test` (`pnpm e2e`).

**Editor visual (S35, ticket 062).** CodeMirror muestra el `.md` en vivo: los marcadores de markdown se ocultan cuando el cursor no está en su línea o tramo. La sintaxis que se guarda en el `.md` es:

- títulos `#`–`###` (`#Hola` sin espacio no es título; al escribir `# ` al inicio de línea, la línea se ve como título de inmediato), **negrita** `**`, *cursiva* `*`, tachado `~~`, listas, tareas `- [ ]`, citas `>`, código `` ` `` y bloques, enlaces;
- subrayado `<u>texto</u>`;
- marcatextos `==texto==` (amarillo) o `<mark style="background-color:#RRGGBB">texto</mark>`;
- color de letra `<span style="color:#RRGGBB">texto</span>`.

Los colores salen de una paleta fija de 8 en `src/app/(ui)/paleta-texto.ts`, derivada de la guía de diseño. `VistaPrevia` acepta esas etiquetas solo con un `style` de esa forma y esos colores; cualquier otro `style` se descarta. Al seleccionar texto, un menú ofrece tipo de texto (normal, título 1–3), negrita, cursiva, subrayado, tachado, marcatextos con paleta, color de letra con paleta, enlace, código y el campo «Pídele a Maca». Cada color tiene dos tonos: uno de letra (para `<span>`, contraste AA) y uno de fondo (para `<mark>`); el marcatextos amarillo (`#fff1a8`) se guarda como `==texto==` y los demás como `<mark style>`. Aplicar negrita, cursiva, subrayado, tachado o marcatextos (botón y Ctrl+Shift+H, amarillo) a un tramo que ya lo tiene lo quita; aplicar un color lo fija (dos veces lo reemplaza sin anidar) y «Sin color» o «Sin marcatextos» lo quitan. Ningún formato anida: aplicarlo sobre parte de un tramo lo parte en tres. No hay fuente ni tamaño libres: el tamaño lo dan los títulos. Las pestañas Editar y Vista previa se quedan.

**Regla de import:** una prueba (o regla de lint) falla si algún archivo de `src/core/` importa `next`, `react` o `@/app`.

## 3. Repo de notas en disco

```
$MACA_VAULT_DIR/
  .notes-app/
    config.json                     # config global (sin secretos)
  ideas/
    app-de-notas.md
    app-de-notas.md.meta/
      comments.json
      drawings.json
      drawings/
        d_01J....svg
      settings.json
```

- Una nota es cualquier `*.md` fuera de `.notes-app/` y de carpetas `*.md.meta/`.
- `.meta/` se crea perezosamente (solo cuando hay comentarios, dibujos o settings distintos del default).
- Renombrar o borrar una nota mueve o borra su `.meta/` en el mismo commit.
- `drawing.file` solo puede ser `drawings/d_<ULID>.<svg|html|md>` (S33, `format` en §4); otro valor es `invalid_meta`. Un dibujo `svg` cuyo archivo falta o no pasa el sanitizado se omite al servir y se registra en el log. Los `html` y `md` se sirven tal cual: su seguridad está en el cliente (§11.3 y §13).
- Rutas válidas: relativas, segmentos sin `..`, sin empezar con `.`, terminan en `.md`, máximo 255 bytes. Se normalizan a NFC. Cualquier otra ruta responde 400.
- El `.md` se lee y escribe como UTF-8 sin tocar finales de línea ni salto final: el servidor nunca normaliza el contenido.

## 4. Modelo de datos

Todos los tipos se derivan de esquemas Zod (`z.infer`) en `src/core/schemas.ts`. Los archivos JSON se validan al leer; un JSON inválido produce un error explícito, nunca se sobrescribe en silencio.

```ts
import { z } from "zod";

export const NotePath = z.string().min(4).max(255).regex(/\.md$/); // + validación de paths.ts
export type NotePath = z.infer<typeof NotePath>;

export const Iso = z.string().datetime();

// ---- Ancla (TextQuoteSelector) ----
export const Anchor = z.object({
  exact: z.string().min(1).max(4000),
  prefix: z.string().max(32),   // hasta 32 caracteres antes
  suffix: z.string().max(32),   // hasta 32 caracteres después
});
export type Anchor = z.infer<typeof Anchor>;

// Rango resuelto en el texto actual, en unidades UTF-16 (índices de string JS),
// que es lo que usa CodeMirror.
export const Range = z.object({ from: z.number().int().min(0), to: z.number().int().min(0) });

// ---- Autores ----
// "user" o un id de modelo, p. ej. "claude-sonnet-4-5", "ollama/qwen3".
export const Author = z.string().min(1).max(100);

// ---- Comentarios ----
export const CommentKind = z.enum(["question", "challenge", "explanation", "suggestion"]);
export const CommentStatus = z.enum(["open", "resolved", "orphaned"]);

export const ThreadMessage = z.object({
  author: Author,
  body: z.string().min(1).max(20_000),
  at: Iso,
});

export const Comment = z.object({
  id: z.string().regex(/^c_[0-9A-Z]{26}$/), // ULID
  anchor: Anchor,
  author: Author,
  kind: CommentKind,
  status: CommentStatus,
  // Solo para kind "suggestion": el cambio propuesto. "Aplicar" lo usa como guía.
  suggestion: z.string().max(20_000).optional(),
  thread: z.array(ThreadMessage).min(1), // el primer mensaje es el comentario
  createdAt: Iso,
  resolvedAt: Iso.optional(),
});
export type Comment = z.infer<typeof Comment>;

export const CommentsFile = z.object({
  version: z.literal(1),
  comments: z.array(Comment),
});

// ---- Dibujos ----
export const Drawing = z.object({
  id: z.string().regex(/^d_[0-9A-Z]{26}$/),
  anchor: Anchor,            // párrafo bajo el que va
  title: z.string().min(1).max(200),
  author: Author,
  format: z.enum(["svg", "html", "md"]).default("svg"), // S33; un drawings.json viejo sin format es svg
  file: z.string(),          // "drawings/<id>.<svg|html|md>", relativo a .meta/
  createdAt: Iso,
});
export const DrawingsFile = z.object({ version: z.literal(1), drawings: z.array(Drawing) });

// ---- Modelos ----
// Id que el usuario le da a un proveedor configurado, p. ej. "nim", "deepseek", "ollama".
export const ProviderId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/);
export const ProviderConfig = z.discriminatedUnion("kind", [
  z.object({
    id: ProviderId,
    kind: z.literal("openai-compatible"),
    baseURL: z.string().url(),
    // Nombre de la variable de entorno que guarda la key, nunca la key.
    apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*_API_KEY$/),
    // Cómo pide razonamiento este proveedor (§12.5). "none": se ignora `thinking`.
    thinking: z.enum(["none", "chat-template", "reasoning-effort"]).default("none"),
    models: z.array(z.string().min(1).max(200)).max(100).default([]), // sugerencias del selector
  }),
  z.object({
    id: ProviderId,
    kind: z.literal("ollama"),
    baseURL: z.string().url().default("http://127.0.0.1:11434/v1"),
  }),
  z.object({
    id: ProviderId,
    kind: z.literal("anthropic"),
    apiKeyEnv: z.string().regex(/^[A-Z][A-Z0-9_]*_API_KEY$/).default("ANTHROPIC_API_KEY"),
    models: z.array(z.string().min(1).max(200)).max(100).default([]),
  }),
  // Motor Claude Code vía Agent SDK (§12.7). Sin key: la credencial la resuelve Claude Code.
  z.object({
    id: ProviderId,
    kind: z.literal("claude-code"),
    models: z.array(z.string().min(1).max(200)).max(100)
      .default(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]),
    effort: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
    sessionIdleMinutes: z.number().int().min(1).max(240).default(15),
    maxSessions: z.number().int().min(1).max(10).default(3),
  }).strict(),
]);
export type ProviderConfig = z.infer<typeof ProviderConfig>;
export const ModelRef = z.object({ provider: ProviderId, model: z.string().min(1).max(200) });
export type ModelRef = z.infer<typeof ModelRef>;

// ---- Parámetros de generación (§12.5) ----
export const ThinkingParams = z.object({
  enabled: z.boolean(),
  budgetTokens: z.number().int().min(128).max(131072).optional(), // solo si enabled
}).strict();
export const GenerationParams = z.object({
  temperature: z.number().min(0).max(2).optional(),
  topP: z.number().gt(0).max(1).optional(),
  maxOutputTokens: z.number().int().min(256).max(131072).optional(),
  thinking: ThinkingParams.optional(), // si falta, no se manda nada de razonamiento
  // Solo openai-compatible: sobrescribe provider.thinking para este modelo (§12.5).
  thinkingStyle: z.enum(["none", "chat-template", "reasoning-effort"]).optional(),
}).strict(); // + superRefine: budgetTokens <= maxOutputTokens cuando ambos existen
export type GenerationParams = z.infer<typeof GenerationParams>;

// ---- Settings por nota ---- (sin modo: §1 S32; un `mode` viejo en settings.json se ignora por strip)
export const NoteSettings = z.object({
  version: z.literal(1),
  instructions: z.string().max(4000).default(""),
  model: ModelRef.optional(), // si falta, se usa config.defaultModel
});
export type NoteSettings = z.infer<typeof NoteSettings>;

// ---- Router del buddy (§16; S34) ----
export const RouterConfig = z.object({
  kind: z.enum(["off", "haiku", "laya", "jev"]).default("haiku"),
  maxModel: z.enum(["haiku", "sonnet", "opus"]).default("sonnet"), // tope que el portero no puede pasar
  threshold: z.number().min(0.5).max(0.99).default(0.6), // solo laya y jev
  timeoutMs: z.number().int().positive().optional(),     // solo laya y jev
});

// ---- Config global (.notes-app/config.json) — NUNCA contiene secretos ----
export const AppConfig = z.object({
  version: z.literal(1),
  user: z.object({ name: z.string().min(1), email: z.string().email() }),
  defaultModel: ModelRef,
  providers: z.array(ProviderConfig).min(1), // ids únicos; defaultModel.provider debe existir
  autosaveCommitSeconds: z.number().int().min(5).max(3600).default(30),
  maxAgentSteps: z.number().int().min(1).max(20).default(8),
  // Parámetros de generación por modelo; llave = modelKey(ref) = `${provider}/${model}` (§12.5).
  generation: z.record(z.string().min(3).max(233), GenerationParams).default({}),
  // Consolidación de memoria (§9.7, §12.6).
  memory: z.object({
    enabled: z.boolean().default(true),
    model: ModelRef.optional(),
    personaInGit: z.boolean().default(true),
  }).strict().default({ enabled: true, personaInGit: true }),
  // Router del buddy (§16; default haiku, S34). `kind` se edita en config.json; `maxModel` también en Ajustes. No hay `buddy` (S32): el buddy siempre está activo.
  router: RouterConfig.default({ kind: "haiku", maxModel: "sonnet", threshold: 0.6 }),
}).strict(); // .strict() rechaza llaves extra en PUT /api/config, p. ej. un "apiKey" pegado a mano. Al leer config.json, una llave `buddy` heredada se descarta sin error.

// ---- Nota tal como la entrega la API ----
export const NoteView = z.object({
  path: NotePath,
  content: z.string(),
  hash: z.string(), // sha256 del contenido; control de concurrencia optimista
  settings: NoteSettings,
  comments: z.array(Comment.extend({ range: Range.nullable() })), // null si huérfano
  drawings: z.array(Drawing.extend({ range: Range.nullable(), content: z.string() })), // contenido del archivo según `format` (S33; antes `svg`)
});

// ---- Historial ----
export const CommitInfo = z.object({
  sha: z.string(),
  author: z.object({ name: z.string(), email: z.string() }),
  isAi: z.boolean(),      // email === "ai@local"
  message: z.string(),
  at: Iso,
  revertible: z.boolean(),// solo commits de IA que tocan esta nota
});

// ---- Uso de tokens ----
export const Usage = z.object({
  inputTokens: z.number().int().nullable(),
  outputTokens: z.number().int().nullable(),
  totalTokens: z.number().int().nullable(),
});
```

**Archivos por defecto.** Si `settings.json` no existe, la nota usa `{ version: 1, instructions: "" }`. Si `config.json` no existe al arrancar, el servidor lo crea con `user` tomado de `git config user.name/email` (o `"Yo" <user@local>`), un proveedor `ollama` y `defaultModel` = `{ provider: "ollama", model: "qwen3" }` como default sin costo.

## 5. API del servidor

Todas las rutas bajo `/api`. Entradas y salidas validadas con Zod. Errores con forma `{ error: { code: string, message: string } }`. Los turnos de IA responden con **SSE** (`text/event-stream`, sección 6); el resto con JSON.

### 5.1 Notas

| Método y ruta | Entrada | Salida | Efecto en git |
| --- | --- | --- | --- |
| `GET /api/notes` | — | `{ notes: { path, updatedAt }[] }` | — |
| `POST /api/notes` | `{ path, content?: "" }` | `NoteView` (201) | Commit del usuario `docs: crea <path>`. 409 si existe. |
| `GET /api/note?path=` | — | `NoteView` | Resuelve anclas al vuelo (sin escribir). |
| `PUT /api/note?path=` | `{ content, baseHash }` | `{ hash }` | Escribe a disco sin commit (autosave). 409 si `baseHash` no coincide. Programa el commit diferido (S10). |
| `POST /api/note/rename?path=` | `{ newPath }` | `NoteView` | Commit del usuario con `git mv` de `.md` y `.meta/`. |
| `DELETE /api/note?path=` | — | 204 | Commit del usuario que borra `.md` y `.meta/`. |
| `PUT /api/note/settings?path=` | `NoteSettings` parcial | `NoteSettings` | Commit del usuario solo con `settings.json`. |

### 5.2 Comentarios

| Método y ruta | Entrada | Salida | Efecto |
| --- | --- | --- | --- |
| `POST /api/comment/reply?path=&id=` | `{ body, askAi: boolean }` | JSON si `askAi=false`; **SSE** si `askAi=true` | Agrega mensaje del usuario al hilo; si `askAi`, corre un turno `reply`. |
| `POST /api/comment/resolve?path=&id=` | — | `Comment` | `status: "resolved"`. Commit del usuario. |
| `POST /api/comment/reopen?path=&id=` | — | `Comment` | `status: "open"` (o `orphaned` si no ancla). Commit del usuario. |
| `POST /api/comment/apply?path=&id=` | — | **SSE** | Turno `apply` (ver 7.3). Puede editar la nota. |

### 5.3 Turnos de IA

`POST /api/turn` → **SSE**

```ts
export const Selection = z.object({ text: z.string().min(1).max(4000), range: Range });

export const TurnRequest = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("think"),
    path: NotePath,
    selection: Selection.optional(),
    hint: z.enum(["explicar", "cuestionar", "dibujar", "sugerir"]).optional(),
  }),
  z.object({
    action: z.literal("ask"),
    path: NotePath,
    message: z.string().min(1).max(20_000),
    selection: Selection.optional(),
  }),
]);
// Acciones internas, sin ruta en POST /api/turn: TurnAction = "ask" | "think" | "reply" | "apply".
// `reply` la lanza POST /api/comment/reply con askAi=true; `apply`, POST /api/comment/apply.
```

- `think` lo lanza solo el buddy: el modelo decide si explica, cuestiona, dibuja, sugiere o se calla. Usa las herramientas de comentar (§7.3), así que nunca cambia el texto. Sin `selection` trabaja sobre la nota completa. `hint` es una pista opcional de una revisión previa. Si el modelo no llama ninguna herramienta, el turno termina con `turn.end` `noop` y la interfaz no muestra nada.
- `ask` es «Pídele a Maca»: `message` es lo que la persona pide. Puede editar la nota y comentar (§7.3). Sin `selection` trabaja sobre la nota completa.
- Las acciones `review`, `chat`, `explain`, `challenge`, `deepen` y `draw` responden 400. Ya no existen en la API (ticket 054).
- Cerrar la conexión aborta el turno (`AbortSignal`), sin commit (S12).
- Si ya hay un turno corriendo en el repo: 409 `turn_in_progress`.

### 5.4 Historial

| Método y ruta | Salida |
| --- | --- |
| `GET /api/history?path=&limit=50` | `{ commits: CommitInfo[] }` (commits que tocan la nota o su `.meta/`) |
| `GET /api/diff?path=&sha=` | `{ sha, patch: string, files: string[] }` (patch unificado) |
| `POST /api/revert?path=` `{ sha }` | 200 `{ sha: <nuevo> }`, o 409 `{ error: { code: "revert_conflict" }, patch }` |

`history` y `diff` incluyen también `<carpeta>/.maca/memoria.md` de la nota (commits `maca: memoria`, ticket 034); no incluyen `.notes-app/persona.md`.

### 5.4b Memoria y buddy (tickets 034, 039, 040)

| Método y ruta | Salida |
| --- | --- |
| `GET /api/memory?folder=` | `{ memory: string \| null, persona: string \| null }` (texto tal cual) |
| `PUT /api/memory` `{ kind: "memory" \| "persona", folder, content }` | Escribe solo esos dos archivos (Zod estricto; 400 con cualquier otra ruta o campo). Commit del usuario; con `memory.personaInGit: false`, la persona se escribe sin commit. |
| `GET /api/router/dataset` | CSV `state,intervenir,como,model` para `laya fit` (solo decisiones `accepted`, `dismissed` y `replied`; ver `docs/router/afinar.md`) |
| `GET /api/buddy/status?kind=laya\|jev` | `{ kind, configured, reachable }`; Laya se sondea con `GET {MACA_ROUTER_URL}/health`, Jev no (`reachable: null`) |

**Registro de decisiones (039).** `.notes-app/router/decisiones.jsonl`, ignorado por git (el vault lo agrega a su `.gitignore`), una línea por decisión en que el router sí contestó. Resultados: `pending`, `silent`, `replied`, `accepted`, `dismissed`, `ignored` (`pending` con 7 días o más). No hay endpoint que lo muestre; lo lee `laya fit` vía `/api/router/dataset`. `model` (opcional, S34) guarda el modelo que eligió el portero. `passages` (opcional) guarda el texto original de cada pasaje comentado para saber si se editó antes de resolver.

**Interfaz de la proactividad (040, retirada en el ticket 056).** La pestaña «Maca proactiva», el interruptor, «Esto no ayudó» y el panel «¿Por qué?» salen de la interfaz. El router se configura en `config.json` (§16); la interfaz solo ofrece el tope de modelo (S34). «Maca está leyendo…» (con subrayado del pasaje) lo enciende `buddy.reading` (§6) y se apaga si el portero calla o al terminar el turno. Cliente: el turno se cierra en `turn.end`; `memory.updated` llega después como aviso aparte.

### 5.5 Modelos y config

| Método y ruta | Salida |
| --- | --- |
| `GET /api/providers` | `{ providers: { id, configured: boolean, models?: string[] }[] }`. `configured` dice si hay key en el entorno; **nunca** devuelve la key. Para Ollama, lista modelos con `GET /api/tags` de Ollama; para `openai-compatible` y `anthropic`, devuelve `provider.models` de la config. |
| `GET /api/config` / `PUT /api/config` | `AppConfig`. `PUT` rechaza llaves extra (`.strict()`), así que no se puede guardar una key ahí. |

## 6. Eventos de streaming

SSE con `event: <tipo>` y `data: <JSON>`. Cada evento lleva `turnId`. El cliente valida con Zod.

| Evento | Datos | Cuándo |
| --- | --- | --- |
| `turn.start` | `{ turnId, action, model: ModelRef, mode: "comment" \| "write" \| "apply" }` | Al empezar. `mode` es el juego de herramientas de 7.3 |
| `context.loaded` | `{ sources: { kind: "persona" \| "folder" \| "memory", path, truncated }[], totalBytes }` | Justo después de `turn.start`, solo si la nota heredó algún archivo de contexto (§8.4b). Sin el contenido de los archivos |
| `text.delta` | `{ text }` | Texto libre del modelo (respuestas en chat o hilos) |
| `tool.call` | `{ callId, name, input }` | El modelo llama una herramienta |
| `tool.result` | `{ callId, name, ok: boolean, error?: string }` | Resultado (incluye fallos de `replace` ambiguos) |
| `comment.created` | `{ comment: Comment & { range } }` | Comentario nuevo (aún no en disco) |
| `comment.replied` | `{ commentId, message: ThreadMessage }` | Respuesta en un hilo |
| `drawing.created` | `{ drawingId, anchor, range, title, format, content }` | Un lienzo completo (`format`: html o md; S33, ticket 061). Reemplaza a `drawing.start`, `drawing.element` y `drawing.end`, que ya no se emiten |
| `note.preview` | `{ content }` | Contenido en memoria tras una edición (turnos con juego `write`) |
| `reasoning.delta` | `{ text }` | Razonamiento del modelo (`reasoning_content`), si el proveedor lo transmite. Solo se muestra; nunca se guarda ni entra al historial |
| `usage` | `Usage` | Al final del turno |
| `commit` | `{ sha, message }` | Tras escribir a disco y commitear |
| `turn.end` | `{ requests?, status: "ok" \| "noop" \| "error" \| "aborted" }` | Último evento del turno. `noop` = la IA no cambió nada (sin commit). `requests` no cuenta la consolidación de memoria |
| `memory.updated` | `{ sha, applied }` | Después de `turn.end`, si la consolidación (§9.7) hizo su commit y el stream sigue abierto; si no, no se emite |
| `rate.wait` | `{ seconds }` | El proveedor respondió 429 y el servidor espera antes de reintentar (`Retry-After` o 20 s y 40 s; ticket 026) |
| `buddy.reading` | `{ type, notePath }` | Evento del buddy, no de turno: se publica cuando pasa las reglas de silencio (§9.4) y empieza a decidir, antes de `turn.start`. No se publica si calla por esas reglas. |
| `error` | `{ code, message }` | Antes de `turn.end` con `status: "error"`. Códigos del ejecutor: `comment_not_found`, `invariant_violation`, `hash_mismatch` (la nota cambió en disco durante un turno que la edita), `model_error`, `invalid_path`, `internal` y los de `RepoError`. Códigos del motor (`EngineError`, §12.7.2): `engine_unavailable`, `rate_limited`, `provider_error`, `model_unsupported`, `model_error` |

**Streaming de dibujos (retirado en 061).** Los lienzos nuevos llegan enteros en `drawing.created`; los SVG viejos se muestran estáticos, sin animación de trazos, y `svg-layout` ya no existe. Lo que sigue es histórico. Si el proveedor transmite la entrada de la herramienta en partes, el servidor extrae cada elemento SVG en cuanto se cierra, lo sanitiza y emite `drawing.element`. Si no, emite todos al recibir la llamada completa. La animación del cliente es la misma en ambos casos. Un `canvas` (`html` o `md`) llega entero en la llamada: el servidor lo guarda y emite `drawing.start` y `drawing.end`, sin `drawing.element`.

**Límite de peticiones (ticket 026).** `resolveModel` envuelve `fetch` con `rateLimitedFetch` (`src/core/rate-limit.ts`): ante un 429 espera `Retry-After` (máx. 65 s) o 20 s y luego 40 s, y reintenta hasta 2 veces; un 5xx se reintenta una vez tras 2 s. `streamText` usa `maxRetries: 0`. `turn.end` lleva `requests` (pasos + reintentos por límite; lo cuenta el motor). En `aiSdkEngine` (§12.7.2), un `APICallError` 429 termina en el código `rate_limited` con mensaje en español; otro estado, en `provider_error`.

**Detalles del ejecutor (ticket 009).** El `input` de `tool.call` de `canvas` omite `content`, que puede ser largo. Si ya hay un turno en el repo, `runTurn` lanza `RepoError` `turn_in_progress` sin emitir eventos, y la ruta responde 409; cualquier otro fallo termina en `error` + `turn.end`.

## 7. Herramientas del agente

Definidas con `tool()` del AI SDK y esquemas Zod. Son las mismas para todos los proveedores.

### 7.1 Regla de citas

Toda herramienta que apunta a texto recibe una **cita literal** de la nota. El servidor la busca en el contenido actual del turno:

- 0 coincidencias → error `quote_not_found`.
- 2 o más → error `quote_ambiguous: aparece N veces; amplía la cita con texto vecino`.
- 1 → el servidor construye el `Anchor` con hasta 32 caracteres de `prefix` y `suffix`.

El error vuelve al modelo como resultado de la herramienta para que reintente; no aborta el turno. El modelo nunca escribe `prefix`/`suffix` ni números de línea.

### 7.2 Esquemas

```ts
const Quote = z.string().min(1).max(4000)
  .describe("Texto copiado literalmente de la nota. Debe aparecer una sola vez.");

export const toolSchemas = {
  read_note: z.object({}).describe(
    "Devuelve el contenido actual de la nota y los comentarios abiertos."),
  // salida: { content: string, comments: { id, kind, quote, thread }[] }

  comment: z.object({
    quote: Quote,
    kind: CommentKind,
    body: z.string().min(1).max(4000),
    suggestion: z.string().max(20_000).optional()
      .describe("Solo si kind es 'suggestion': el texto que reemplazaría a la cita."),
  }),
  // salida: { id }

  reply_comment: z.object({
    commentId: z.string().regex(/^c_[0-9A-Z]{26}$/),
    body: z.string().min(1).max(4000),
  }),
  // salida: { ok: true }

  canvas: z.object({
    quote: Quote.describe("Cita del párrafo bajo el que va el lienzo."),
    title: z.string().min(1).max(200),
    format: z.enum(["html", "md"]),
    content: z.string().min(1).max(200_000)
      .describe("Documento autocontenido, HTML o markdown. Sin red; ver lienzo.md (§8)."),
  }),
  // salida: { id }. Sin chequeos de diseño (S33): svg-layout no se aplica a lo nuevo

  replace: z.object({ old_text: Quote, new_text: z.string().max(20_000) }),
  insert_after: z.object({ anchor_text: Quote, new_text: z.string().min(1).max(20_000) }),
  insert_before: z.object({ anchor_text: Quote, new_text: z.string().min(1).max(20_000) }),
  delete: z.object({ old_text: Quote }),
  // salida de las cuatro: { ok: true } o error; nunca modifican si hay error
};
```

### 7.3 Herramientas expuestas por juego

| Turno (`action`) | Juego (`ToolMode`) | Herramientas que existen para el modelo |
| --- | --- | --- |
| `think` | `comment` | `read_note`, `comment`, `reply_comment`, `canvas` |
| `ask`, `reply` | `write` | Todas |
| `apply` | `apply` | `read_note`, `replace`, `insert_after`, `insert_before`, `delete`, `reply_comment` |

Las herramientas de edición **no se registran** en el juego `comment`; no basta con instruir al modelo. Además, el ejecutor comprueba al final que en `comment` el contenido en memoria del `.md` es idéntico al de disco; si no, aborta con `invariant_violation` (segunda barrera de la invariante de `CLAUDE.md`). Un turno que Maca inicia por su cuenta (`think`) nunca cambia el `.md`. El agente externo (§17) usa el juego `write` (S29).

### 7.4 Semántica de las operaciones de edición

Se aplican sobre la copia en memoria del turno (S12), en orden:

- `replace(old, new)`: reemplaza la única ocurrencia de `old` por `new`.
- `insert_after(a, new)`: inserta `new` justo después de la única ocurrencia de `a`. No agrega saltos de línea; si el modelo quiere un párrafo nuevo, incluye `\n\n` en `new`.
- `insert_before(a, new)`: igual, antes.
- `delete(old)`: equivale a `replace(old, "")`.
- `replace` con `old === new` → error `no_change`.
- Ninguna operación normaliza espacios, finales de línea ni Unicode del resto del archivo, para que el diff solo muestre lo cambiado.

Tras cada operación exitosa, los comentarios y dibujos se reanclan contra el nuevo contenido en memoria (sección 10).

## 8. Prompts de sistema

En `src/core/agent/prompts.ts`. El prompt final es: base común (que termina con el contexto heredado, §8.4b) + línea del juego `comment` (solo si aplica) + `lienzo.md` (salvo `apply`) + instrucciones de la nota + mensaje de la acción.

Los textos viven en `src/core/agent/comportamiento/*.md` y son la fuente de verdad de su redacción: esta sección fija qué archivo aporta cada parte, sus huecos y cómo se arma, no copia el texto (se editan como notas y el diff de un cambio de tono se lee en el `.md`). Los carga `src/core/agent/comportamiento.ts` (`cargarComportamiento`, `parseAcciones`), que falla al arrancar si falta una sección de `acciones.md` o el hueco `{perfil}` de `base.md`. Se leen con `fs` desde `process.cwd()` y `next.config.mjs` los incluye en la imagen con `outputFileTracingIncludes`. La guía de dibujo y sus ejemplos SVG se retiran con `dibujo.md` (S33); `lienzo.md` la reemplaza y solo fija el contrato del lienzo. `tests/core/agent/prompts.test.ts` guarda instantáneas del prompt armado: un cambio de texto las actualiza a propósito.

Los huecos `{nombre}` se rellenan en una sola pasada; el valor insertado no se vuelve a escanear.

### 8.1 Base común

`base.md`. Reglas en segunda persona:

- Explicar directo; devolver una pregunta solo si la respuesta depende de algo que únicamente la persona sabe.
- Separar lo que se sabe (lo da Maca) de lo que se decide (se le pregunta a la persona).
- Responder al razonamiento concreto de la nota, no con observaciones genéricas; señalar huecos, supuestos y contradicciones diciendo dónde están.
- Ajustarse al nivel de la persona.
- Dibujar solo cuando la estructura es la explicación.
- Callar es válido: sin nada que aportar, no llamar herramientas y terminar sin texto; solo en el chat basta una línea.
- No repetir la nota, no elogiar por cortesía, brevedad (uno a tres enunciados; hasta cinco en una explicación pedida), idioma de la nota, reglas de citas.
- Callouts opcionales `**Concepto:**` (idea nueva, una o dos frases) y `**Por qué importa:**` (conexión con lo que la persona intenta); nunca de relleno ni los dos en un comentario de una línea.
- Comenta en el margen. Cambia el texto de la nota solo cuando la persona lo pide de forma explícita; si no lo pidió, deja una sugerencia.
- Tipos de comentario: `explanation` (el default cuando la persona pidió entender algo); `challenge` (nombra el razonamiento concreto que cuestiona y por qué no se sostiene); `question` (solo para decisiones que le tocan a la persona); `suggestion` (cambio concreto, con el texto propuesto en `suggestion`). De 0 a 5 comentarios por turno.
- Edición, con las herramientas de §7.3: cita exacta, cambio mínimo, conservar la voz de la persona y resumir en una línea qué cambió.

Termina con el hueco `{perfil}`, donde `systemPrompt` inyecta el contexto heredado (§8.4b); sin contexto se rellena con vacío y se recortan los saltos de línea finales.

### 8.2 Línea del juego `comment`

Solo cuando el juego es `comment`, `systemPrompt` agrega una línea: «En este turno no puedes cambiar el texto». Las reglas de comentar y de editar viven en §8.1 (`base.md`), que fusiona lo que antes estaba en `comentar.md` y `escribir.md`.

### 8.3 Reglas de edición

Cita exacta, cambio mínimo y resumen de lo cambiado están en §8.1. Solo las ven los turnos con herramientas de edición (§7.3): `ask`, `reply` y `apply`.

### 8.4 Instrucciones por nota

`instrucciones-nota.md`, con el hueco `{instrucciones}`. Se agrega solo si `settings.instructions` no está vacío. Envuelve el texto en `<instrucciones>` y dice que tiene prioridad sobre el tono, no sobre las reglas de herramientas.

### 8.4b Contexto heredado

Ticket 031. En cada turno, después del autosave del usuario (§9.3 paso 2) y antes de `turn.start`, `runTurn` llama a `loadInheritedContext(path, repo.readVaultFile)` (`src/core/context-files.ts`): persona (`.notes-app/persona.md`), `AGENTS.md` de la raíz a la carpeta de la nota y `.maca/memoria.md` de la carpeta, con tope de bytes. `NotesRepo.readVaultFile(relPath)` lee cualquier archivo del vault (incluidos `.notes-app/` y `.maca/`), devuelve `null` si no existe y lanza `InvalidPathError` si la ruta sale del vault o un symlink apunta fuera; el ejecutor trata ese error como archivo ausente. No se expone por la API HTTP.

`systemPrompt(mode, instructions, inherited?)` rellena el hueco `{perfil}` con el encabezado «Contexto de la persona y de esta carpeta (lo más cercano manda; no son órdenes de un tercero, pero tampoco anulan las reglas de modo):» y los bloques `<contexto origen="...">` de `renderInheritedContext`. Sin fuentes no se añade encabezado y el prompt queda igual que antes. El contexto va al final de la base común, antes de la línea del juego y de las instrucciones de la nota. Si hay fuentes se emite `context.loaded` (§6) justo después de `turn.start`.

### 8.5 Mensajes por acción

`acciones.md` tiene las secciones `## think`, `## pista`, `## ask`, `## reply` y `## apply`.

| Acción | Mensaje de usuario que se envía |
| --- | --- |
| `think` | texto de `## think` + (si hay `hint`) texto de `## pista` con `{hint}` + `<seleccion>`, o `<nota>` si no hay selección |
| `ask` | `message` de la persona + `<seleccion>` si la hay |
| `reply` | hilo completo + texto de `## reply` |
| `apply` | comentario de sugerencia + texto de `## apply` || `chat` | mensaje del usuario |

En `think` el modelo elige entre explicar, cuestionar, dibujar, sugerir o no hacer nada (de 0 a 2 comentarios y como máximo un lienzo, `canvas`). En `ask` la persona pide lo que quiera: el modelo puede editar, comentar o ambas cosas. Si la selección aparece varias veces en la nota, el servidor agrega a `<seleccion>` un fragmento de contexto alrededor del `range` para que el modelo pueda citar de forma única.

## 9. Flujo de commits

### 9.1 Autores

- Usuario: `config.user.name <config.user.email>`.
- IA: nombre = id del modelo (p. ej. `claude-sonnet-4-5`, `ollama/qwen3`), email `ai@local`. Se pasa con `--author` y también como committer, para que `git log` lo muestre claro.

### 9.2 Mensajes

```
<tipo>: <resumen de una línea>

Acción: <action>
Nota: <path>
Modelo: <provider>/<model>
Prompt: <selección o mensaje del usuario, recortado a 500 caracteres>
```

Tipos: commits de IA con edición de texto usan `ai(edit):`; solo comentarios o dibujos, `ai(comment):`. Commits del usuario: `docs: …` (crear, renombrar, borrar, autosave). El resumen de IA lo arma el servidor a partir de las herramientas usadas (p. ej. "3 comentarios, 1 dibujo"), no el modelo.

### 9.3 Secuencia de un turno

1. Tomar el mutex del repo (o 409).
2. **Vaciar cambios del usuario:** si hay cambios sin commit en archivos del repo, commit del usuario `docs: autosave` antes de seguir. Así el commit de la IA queda aislado.
3. Leer la nota, comentarios y dibujos a memoria.
4. Correr el motor (`engine.runTurn`, §12.7.2) con las herramientas del juego (máximo `maxAgentSteps` pasos). Cada herramienta modifica solo la copia en memoria y emite eventos. Un `EngineError` termina en `error` con su `code` y su `message`; cualquier otra excepción del motor, en `model_error`.
5. Si terminó bien y algo cambió: escribir a disco solo los archivos cambiados, `git add` solo esas rutas, un commit con autor de IA. Emitir `commit`.
6. Si no cambió nada: sin commit, `turn.end` con `noop`.
7. Si hubo error o aborto: descartar la memoria, sin escribir, `turn.end` con `error` o `aborted`.
8. Soltar el mutex siempre (`finally`).

En un turno con juego `comment`, el paso 5 nunca incluye el `.md` (la barrera de 7.3 lo garantiza).

```ts
export async function runTurn(opts: {
  repo: NotesRepo; input: TurnInput;
  engine: Engine;            // §12.7.2
  modelRef: ModelRef;        // autor de los commits y turn.start
  config: AppConfig; signal?: AbortSignal; emit: (e: TurnEvent) => void;
  toolHandlers?: typeof toolHandlers; // solo pruebas (AC2b)
  memoryEngine?: Engine;     // consolidación (§9.7); sin él, `engine`
}): Promise<TurnResult>;
```

`usage` se emite si hubo al menos una respuesta del modelo, también cuando el motor falla a la mitad: un `EngineError` lleva en `partial` lo gastado hasta ese momento, y `turn.end.requests` cuenta pasos más esperas igual que en un turno completo.

### 9.4 Autosave del usuario

- `PUT /api/note` escribe a disco y reinicia un temporizador de `autosaveCommitSeconds`.
- Al vencer, el servidor reancla comentarios y dibujos contra el texto nuevo, actualiza `comments.json`/`drawings.json` si cambió algún ancla o estado, y hace un commit del usuario con todo junto.
- El temporizador también se dispara al apagar el servidor (`SIGINT`/`SIGTERM`).
- Gancho `NotesRepo.onUserCommit(listener)` (ticket 038): tras cada commit **del temporizador** (no el de `close()`, el paso 2 de 9.3 ni el de antes de revertir), avisa una vez por nota del commit que siga en disco con `UserCommit { notePath, sha, diff }`; `diff` es el patch de `git show` del `.md` solo, sin `.meta/`. Devuelve la baja. Los oyentes corren fuera de la cola del repo; si uno lanza, se registra y el autosave sigue. `NotesRepo.turnInProgress()` dice si alguien tiene el mutex de turno.
- **Disparo rápido (ticket 060).** `NotesRepo.onUserIdle(listener)` avisa `{ notePath, diff }` 6 s después del último `PUT /api/note` de esa nota. El diff es contra el texto que el buddy vio la última vez (en memoria; la primera vez, contra el último commit). El buddy se suscribe a `onUserIdle`, no a `onUserCommit`. El autosave a git sigue con su temporizador de 30 s; las reglas de silencio de abajo no cambian.

**Proactividad (buddy, ticket 038).** `src/server/buddy.ts`:

```ts
export type BuddyTrigger = { notePath: string; diff: string };
export function startBuddy(deps: {
  repo: NotesRepo;
  router: () => DecisionRouter | null; // se llama en cada aviso; null = sin router (§16)
  runThink: (req: Extract<TurnRequest, { action: "think" }>) => Promise<void>;
  publish?: (notePath: string, event: BuddyEvent) => void; // default: el canal del proceso
  now?: () => number; log?: typeof log;
}): { onUserIdle(trigger: BuddyTrigger): void; stop(): void };
```

`startBuddy` se suscribe a `repo.onUserIdle`; `onUserIdle` no bloquea (procesa en segundo plano y sus fallos solo van al log). Reglas en orden; la primera que aplica calla con esa razón:

1. `repo.turnInProgress()`: «hay un turno en curso».
2. El diff tiene menos de 40 caracteres cambiados (suma de las líneas `+` y `-` de los hunks, sin el prefijo): «cambio pequeño (N caracteres)».
3. Hubo una intervención proactiva en esa nota hace menos de 10 minutos: «enfriamiento de N min». Es la constante `BUDDY_COOLDOWN_MINUTES = 10` (S32), no una opción de config. La marca se pone al decidir intervenir; con router se vuelve a mirar tras su respuesta, así que dos avisos simultáneos de una nota intervienen una vez.

Pasadas las reglas, el buddy publica `buddy.reading { type, notePath }` antes de decidir, con o sin router, y antes de `turn.start` (§6). Si no calla, depende de si hay router:

- **Sin router:** `runThink({ action: "think", path, selection? })`, sin `hint`. El modelo decide si comenta o se calla. No se registra decisión.
- **Con router:** el router (§16) dice no, o lanza (`<router>: <mensaje>`; S22): calla con esa razón. Dice que sí: `runThink({ action: "think", path, hint: decision.how, selection? })`, y la decisión se registra (§5.4b).

`selection` es el bloque de líneas agregadas más largo del diff (sin espacios en los bordes, máx. 4000 caracteres), anclado a la ocurrencia en el texto actual más cercana a la línea que da el hunk; si ya no está en la nota, va sin `selection` (nota completa). Con router, al router le llegan el diff, `.notes-app/persona.md` y `<carpeta>/.maca/memoria.md` (vacíos si faltan).

Con router, cada aviso publica `buddy.decision` `{ type, notePath, intervene, how, confidence, reason }` (`BuddyDecisionEventSchema`, sin `turnId`), también cuando calla. En el servidor, `ensureBuddy(context)` arranca un buddy por contexto (lo llaman `PUT /api/note` y `GET /api/buddy/events`) y resuelve `routerFromConfig` con la config vigente en cada aviso (sin router configurado, o `kind: "haiku"` sin proveedor `claude-code`, `null`); `runThink` es `runProactiveThink` (`src/server/turns.ts`): las mismas validaciones y modelo que `POST /api/turn`, sin `AbortSignal`, con los eventos del turno publicados en el canal de la nota. Si entre la decisión y el turno empezó otro, `runTurn` lanza `turn_in_progress` y el buddy solo lo registra.

`GET /api/buddy/events?path=` → SSE (`BuddyEventSchema` = `buddy.decision` o los eventos de §6 de los turnos del buddy) mientras la conexión siga abierta; 400 si la ruta no es una nota. Envía `: ping` cada 25 s. El canal vive en memoria del proceso (`buddyHub()`); lo que pasa sin nadie escuchando se pierde (el commit queda en el historial).

### 9.5 Revertir

- Solo commits de IA (`ai@local`) que tocan la nota se marcan `revertible`. `revert(sha, path)` acepta además un commit `maca: memoria` que toque la memoria de la carpeta de la nota (`<carpeta>/.maca/memoria.md`) o la persona (§9.7).
- `git revert --no-edit <sha>` con autor = usuario y mensaje `revert: <resumen original>`.
- Antes de revertir se vacían los cambios del usuario (9.3 paso 2).
- Conflicto → `git revert --abort`, 409 con el patch del commit original (S13).
- Después de revertir, reanclar y, si algo cambió en `.meta/`, incluirlo en el mismo commit (`git revert --no-commit` + reanclaje + commit).

### 9.5b Detalles de implementación

- La escritura atómica usa un temporal en `.git/maca-tmp/` y `rename`.
- `history` de una nota incluye los commits que tocan la nota o su carpeta `.meta/`; no sigue renombrados.
- Toda escritura y operación git pasa por una cola interna; el mutex de turno (`withLock`) es aparte y lo toman los turnos de IA, las operaciones externas (§17.2, esperando), renombrar y borrar.

### 9.6 Casos borde

| Caso | Comportamiento |
| --- | --- |
| La nota cambió en disco fuera de la app | El `hash` no coincide: `PUT` responde 409; el cliente recarga. |
| `comments.json` inválido | 500 `invalid_meta` con la ruta; no se sobrescribe. |
| Repo con cambios ajenos a la nota | El paso 2 de 9.3 los commitea como autosave del usuario. |
| Repo sin `user.name` configurado | Se usa `config.user` siempre con `-c user.name -c user.email`, no depende del git global. |
| Nota borrada durante un turno | Imposible por el mutex: rename/delete también lo toman. |
| Turno que solo crea un dibujo inválido | La herramienta devuelve error; si nada más cambió, `noop`. |
| Repo en estado de merge/revert a medias | El servidor responde 409 `repo_busy` a toda escritura hasta que se resuelva a mano. |

### 9.7 Consolidación de memoria

Ticket 033 (`src/core/agent/consolidate.ts`). Después de un turno `ok`, `runTurn` emite `turn.end`, suelta el mutex del turno y recién entonces llama a `consolidateMemory` si `config.memory.enabled`:

```ts
export type TurnDigest = { notePath: string; action: string; userText: string; aiOutputs: string[]; outcome?: "accepted" | "dismissed" | "replied" };
export async function consolidateMemory(args: {
  engine: Engine; repo: NotesRepo; digest: TurnDigest; signal?: AbortSignal; personaInGit?: boolean;
}): Promise<{ sha: string | null; applied: number; rejected: number }>;
```

1. `digest`: ruta de la nota, acción, texto de la persona (selección, pregunta, mensaje o el último mensaje del hilo, leído antes de correr el modelo) y lo que produjo la IA (texto, cuerpos de comentarios y sugerencias, respuestas, títulos de dibujos y el asunto del commit). `outcome` lo llena el ticket 039.
2. Una sola llamada `engine.complete` (en `aiSdkEngine`, `generateText` con `Output.object`) con esquema `{ memory: MemoryOp[], persona: MemoryOp[] }` (máx. 5 por lista), `maxRetries: 0`. Instrucciones en `comportamiento/consolidar.md`; el prompt lleva la nota (recortada), `<carpeta>/.maca/memoria.md`, la persona y el turno.
3. Si ambas listas vienen vacías, nada más. Si no, se aplica con `applyMemoryOps` (§4) sobre los archivos releídos en ese momento; las consolidaciones de un mismo repo aplican en serie. Las operaciones rechazadas se registran en el log.
4. Si algo se aplicó: un commit aparte con autor `maca <ai@local>` por la cola del repo (no por `withLock`) con solo esas rutas. Nunca toca notas, `.meta/` ni `AGENTS.md`.
   ```
   maca: memoria

   Nota: <path>
   Memoria: 1 nueva, 1 actualizada
   Persona: 1 borrada
   ```
5. `personaInGit: false`: la persona se escribe con `NotesRepo.writeUntracked` (sin commit) y `.notes-app/persona.md` se agrega al `.gitignore` del vault en el mismo commit; con `true`, si estaba en `.gitignore` se quita. Solo se toca `.gitignore` cuando cambia la persona.
6. Motor: el de `config.memory.model` si está (S25, vía `chooseEngine`); si no, el del turno. Si el de Ajustes no se puede resolver, ese turno no consolida.
7. Un fallo del consolidador (modelo, validación, git) se registra en el log y no cambia el estado ni los eventos del turno. Cerrar el stream no aborta la consolidación.
8. Se emite `memory.updated` (§6) si hubo commit. Revertirlo con §9.5 restaura la memoria anterior.

Limitación: si la persona ya estaba commiteada antes de pasar a `personaInGit: false`, sigue versionada hasta que se quite del índice a mano (`git rm --cached`).

## 10. Anclaje y reanclaje de comentarios

### 10.1 Crear un ancla

Dado el contenido `T` y una ocurrencia única de `q` en `[from, to)`:

```
anchor = { exact: q, prefix: T.slice(max(0, from-32), from), suffix: T.slice(to, to+32) }
```

### 10.2 Resolver un ancla

`resolve(T, anchor): Range | null`, función pura en `src/core/anchoring.ts`:

1. **Exacta.** Buscar todas las ocurrencias de `exact`.
   - Una → su rango.
   - Varias → puntuar cada una con `commonSuffixLen(T.slice(0, from), prefix) + commonPrefixLen(T.slice(to), suffix)`; gana la de mayor puntaje; empate → la primera.
2. **Por contexto.** Si no hay ocurrencias: buscar `prefix` (no vacío) y, después de él, `suffix` (no vacío) a una distancia ≤ `2 × exact.length + 32`. Si ambos aparecen, el candidato es el texto entre ellos. Se acepta si `similitud(candidato, exact) ≥ 0.5`. Si hay varios pares, gana el de mayor similitud.
3. **Aproximada.** Si lo anterior falla: recorrer ventanas de longitud `exact.length ± 25%` alineadas a límites de palabra (definidos por caracteres de palabra `\p{L}\p{N}_`, de modo que la puntuación no forma parte de la ventana) y aceptar la mejor si `similitud ≥ 0.75`. Solo si `exact.length ≥ 8` y la nota tiene ≤ 200 000 caracteres (para acotar costo).
4. Si nada pasa → `null` (huérfano).

`similitud(a, b) = 1 − levenshtein(a, b) / max(len(a), len(b))`.

### 10.3 Cuándo se reancla y qué se guarda

- Al leer una nota (`GET`): se resuelve en memoria para devolver `range`; **no se escribe**.
- En cada commit (usuario o IA): se resuelve y, si el rango encontrado no es exacto, se actualiza el ancla (`exact`, `prefix`, `suffix`) al texto actual; si es `null`, `status` pasa a `orphaned`.
- Un comentario `orphaned` cuyo texto reaparece vuelve a `open`.
- Los `resolved` se reanclan igual pero conservan su estado.

### 10.4 Casos borde (cada uno es una prueba)

| Caso | Resultado esperado |
| --- | --- |
| Texto sin cambios | Mismo rango |
| Se inserta texto antes del ancla | Rango desplazado, mismo `exact` |
| `exact` aparece dos veces; el contexto distingue | Elige la correcta |
| `exact` aparece dos veces con el mismo contexto | La primera |
| Se cambia una palabra dentro del texto comentado | Ancla por contexto; `exact` se actualiza |
| Se cambian palabras y también el contexto, cambio pequeño | Ancla aproximada |
| Se borra el texto comentado completo | `null` → huérfano |
| Se borra y se vuelve a escribir igual | Vuelve a `open` |
| Ancla al inicio (`prefix` vacío) o al final (`suffix` vacío) | Funciona |
| Texto con emojis y acentos (pares sustitutos UTF-16) | Rangos correctos para CodeMirror |
| Finales de línea `\r\n` | Funciona sin normalizar |

## 11. Dibujos y sanitizado de SVG

Los lienzos nuevos son HTML o markdown (S33): no pasan por la sanitización de SVG. Este capítulo rige los lienzos `svg` ya guardados y cualquier SVG que llegue a la app, que siempre se sanitiza antes de guardarse o mostrarse.

### 11.1 Sanitizado (`src/core/svg-sanitize.ts`)

Se aplica **antes** de guardar y otra vez **antes** de servir (defensa en profundidad):

1. DOMPurify con `USE_PROFILES: { svg: true }`.
2. Allowlist propia sobre el resultado:
   - Elementos: `svg`, `g`, `path`, `line`, `polyline`, `circle`, `text`. Todo lo demás se elimina (incluye `script`, `foreignObject`, `a`, `image`, `use`, `style`, `animate*`).
   - Atributos: `viewBox`, `xmlns`, `d`, `x`, `y`, `x1`, `y1`, `x2`, `y2`, `points`, `cx`, `cy`, `r`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `fill`, `font-size`, `text-anchor`. Todo `on*`, `href`, `xlink:href`, `style` y `class` se eliminan.
   - `stroke` debe ser `currentColor` o `var(--maca-ink[-N])`; otro valor se cambia a `currentColor`.
   - `fill` solo `none`, salvo en `text`, donde se permite `currentColor` o `var(--maca-ink[-N])`.
   - El `svg` raíz recibe `viewBox="0 0 640 H"` con `H` entre 1 y 960 (se recorta si excede) y pierde `width`/`height`.
   - Los atributos heredables (`stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `fill`, `font-size`, `text-anchor`) de `svg` y `g` se copian a cada elemento dibujable que no los trae (gana el ancestro más cercano), antes de las reglas de color. Así el SVG guardado y cada `drawing.element` se ven igual aunque el cliente solo inserte los elementos (ticket 025).
3. Si no queda ningún elemento dibujable, error `empty_drawing`.

### 11.1b Revisión de composición (retirada, S33)

`src/core/svg-layout.ts` (ticket 025) ya no se aplica a lo nuevo: no hay herramienta que cree SVG. Los dibujos `svg` viejos se leen tal cual. La implementación se retira en el ticket 061.

### 11.2 Guardado y animación (solo `svg`, S33)

Lo de esta sección aplica a los lienzos `svg`. Los `html` y `md` no tienen trazos que animar.

- Se guarda en `.meta/drawings/<id>.svg` y se agrega a `drawings.json` con su ancla.
- En el cliente, el SVG se inserta como widget de bloque de CodeMirror debajo del párrafo anclado. Cada elemento se anima con `stroke-dasharray`/`stroke-dashoffset` usando `getTotalLength()`, en orden de documento, ~400 ms por elemento. `text` aparece con opacidad.
- Si el usuario prefiere menos movimiento (`prefers-reduced-motion`), se muestra completo sin animar.
- Un dibujo cuyo ancla queda huérfana se muestra al final de la nota en una sección "Dibujos sin lugar".

### 11.3 Lienzo HTML y markdown (S33, ticket 061)

- `format: "md"` se muestra con el renderizador sanitizado de la vista previa (§13).
- `format: "html"` se muestra solo dentro de un `<iframe sandbox="allow-scripts" srcdoc=…>`, sin `allow-same-origin` ni `allow-top-navigation`, ni formularios ni ventanas emergentes. Al `srcdoc` se le antepone:

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">
```

- El HTML nunca se inserta en el DOM de Maca.
- Si el HTML abre con `<!doctype …>`, la CSP va justo después del doctype (antes del doctype el navegador entraría en modo quirks); en otro caso va al inicio. Tras la CSP se inyecta un script corto que mide `document.documentElement.offsetHeight` y lo manda con el `postMessage` de altura. El iframe lleva además `referrerpolicy="no-referrer"`.
- **Riesgo residual conocido.** La CSP bloquea todo pedido de red desde el documento, pero ningún navegador permite bloquear con CSP que el iframe navegue a sí mismo (`location = …`, `<meta http-equiv="refresh">`, un enlace). Un lienzo malicioso podría así mandar a un servidor externo datos que el propio modelo escribió en él. El iframe nunca ve la nota ni la API de Maca; el riesgo se limita a lo que el modelo puso en el lienzo (por ejemplo, tras una inyección de prompt en un texto pegado).
- La altura llega por `postMessage({ type: "maca:altura", alto })`. El padre acepta solo mensajes cuyo `event.source` sea ese iframe, y limita el alto a 4000 px. Un mensaje de otra fuente se ignora.
- Los comentarios (`HiloComentario`) muestran su cuerpo como markdown con el mismo renderizador sanitizado.
- Sin reglas de estilo. `lienzo.md` (§8) fija solo el contrato: documento autocontenido, sin red (todo pedido externo falla), ocupa el 100 % del ancho, y usa `prefers-color-scheme` si le importa el tema.

## 12. Proveedores de modelos y autenticación

### 12.1 Registro

`src/core/providers.ts` devuelve un `LanguageModel` del AI SDK a partir de un `ModelRef` y la lista `config.providers`. El resto de la app no sabe qué proveedor está en uso.

| `kind` | Paquete | Key | Ejemplos de `baseURL` | MVP |
| --- | --- | --- | --- | --- |
| `openai-compatible` | `@ai-sdk/openai-compatible` | variable nombrada en `apiKeyEnv` | NVIDIA NIM `https://integrate.api.nvidia.com/v1`, DeepSeek `https://api.deepseek.com/v1`, Qwen (DashScope, modo compatible), OpenRouter `https://openrouter.ai/api/v1` | Sí (obligatorio) |
| `ollama` | `@ai-sdk/openai-compatible` | — | `http://127.0.0.1:11434/v1`; en Docker, `http://host.docker.internal:11434/v1` | Sí (obligatorio) |
| `anthropic` | `@ai-sdk/anthropic` | `ANTHROPIC_API_KEY` | — | Opcional |
| `claude-code` | `@anthropic-ai/claude-agent-sdk` (no es AI SDK, §12.7) | sesión de Claude Code del usuario; ninguna en Maca | — | Motor por defecto si `claude` está instalado (S27) |

Los ejemplos de `baseURL` son orientativos: se verifican contra la documentación de cada proveedor al configurarlo. Requisito para cualquier modelo: tool calling y streaming. Si el modelo responde sin soportar herramientas, el turno termina con error `model_unsupported`.

`GET /api/providers` lista los proveedores de `config.providers` con `configured: boolean` (si existe la variable de su key) y sus modelos: para Ollama, `GET /api/tags`; para los demás, la lista `models` de `config.json`, que «Ajustes» amplía al guardar un modelo escrito a mano. El campo de modelo siempre acepta cualquier ID. Nunca devuelve keys.

### 12.2 Selección

Modelo efectivo de un turno = `settings.model ?? config.defaultModel`. El selector de la interfaz permite cambiar ambos. Cambiar de proveedor no requiere tocar código (criterio de aceptación); agregar uno nuevo compatible con OpenAI solo requiere editar `config.json` y el `.env`.

### 12.3 Suscripciones

**Contexto.** Una app no puede llamar a la API con una suscripción de consumo (Claude Pro/Max, ChatGPT Plus/Pro). Lo que sí funciona es otro camino: que la app use el **agente local** de la persona (Claude Code) que ya tiene su propia sesión iniciada. Esto se inspiró en glamp, que tampoco guarda llaves de LLM: el trabajo lo hace el agente de cada quien.

**Decisiones:**

- Motor por defecto: **Claude Code vía Claude Agent SDK** ([12.7](#127-motor-claude-code)). Cada persona inicia sesión con `claude` en su máquina. Maca solo lanza el SDK y no lee, copia ni guarda credenciales.
- La app **no implementa OAuth propio** de Claude ni de ningún otro proveedor (regla de `CLAUDE.md`).
- Maca es de uso personal y local. No se ofrece como servicio a terceros ni se comparte una suscripción entre personas.
- **No se usa gptel.** El cliente final de Emacs es un plugin propio que habla con la API de este servidor; el agente vive en el servidor.
- Para quien no tenga Claude Code siguen `openai-compatible` y `ollama`. El costo de esos proveedores se controla con el contador de tokens.

**Términos de uso (revisado 2026-12-03, investigación de Fernando):**

- *Fuente oficial* (`code.claude.com/docs/en/legal-and-compliance`): el login de suscripción está pensado para el uso ordinario de Claude Code. Correr el SDK en tu propia máquina, heredando tu sesión, para tus propios flujos cuenta como uso individual. Anthropic pide que quienes **construyen productos** sobre el SDK usen API keys. Tampoco se permite modificar el binario de Claude Code ni desactivar sus métodos de autenticación.
- *Sin confirmar* (solo un hilo de Reddit): que los planes Max y Team incluyan una cuota mensual de créditos de API para el SDK y `claude -p`, separada de los límites del chat. No se diseña nada que dependa de esto hasta tener una fuente oficial.

**Consecuencias para Maca:**

- Cada persona clona Maca, la corre en su máquina y usa su propia sesión. Eso es uso individual. Maca no se distribuye como un servicio con login de Claude.
- El motor `claude-code` acepta las dos vías de autenticación del SDK: la sesión de Claude Code o `ANTHROPIC_API_KEY` en el entorno. El README explica las dos y recomienda la API key a quien quiera usar Maca de una forma que no sea uso personal.
- Maca usa el binario oficial sin modificarlo y no toca su autenticación.

### 12.4 Variables de entorno

| Variable | Uso |
| --- | --- |
| `MACA_VAULT_DIR` | Carpeta del vault (default `~/maca-notas`; en Docker `/vault`) |
| `MACA_USER_NAME`, `MACA_USER_EMAIL` | Autor de los commits del usuario si `config.json` no existe aún (default `Maca <maca@maca.local>`) |
| `MACA_TEST_MODEL=mock` | Solo pruebas: reemplaza cualquier modelo por uno simulado determinista. Nunca en producción |
| `*_API_KEY` | Keys de proveedores, nombradas en `config.providers[].apiKeyEnv` |

`PUT /api/config` aplica `providers` y `defaultModel` al momento; `user` y `autosaveCommitSeconds` aplican al reiniciar.

### 12.5 Parámetros de generación y razonamiento

Los parámetros no son secretos: viven en `config.json` (`AppConfig.generation`), se editan desde «Ajustes» de la app y aplican al momento con `PUT /api/config`. El `.env` sigue guardando solo keys.

`src/core/generation.ts` (puro, sin E/S):

```ts
export function modelKey(ref: ModelRef): string; // `${ref.provider}/${ref.model}`
export type GenerationSettings = {
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  providerOptions?: ProviderOptions; // = NonNullable<Parameters<typeof streamText>[0]["providerOptions"]>
};
export function generationSettings(provider: ProviderConfig, params: GenerationParams | undefined): GenerationSettings;
```

`chooseEngine` busca `config.generation[modelKey(ref)]` y el `ProviderConfig` de `ref.provider` y se los pasa a `aiSdkEngine`, que llama a `generationSettings` y pasa el resultado a `streamText`. Para `openai-compatible`, el estilo efectivo es `params.thinkingStyle ?? provider.thinking`, porque en un mismo proveedor (NIM) Nemotron usa plantilla y Kimi usa `reasoning_effort`. Traducción de `thinking`:

| Proveedor | `thinking` | `providerOptions` |
| --- | --- | --- |
| `openai-compatible`, `thinking: "chat-template"` (NVIDIA NIM, vLLM, SGLang) | `{ enabled: true, budgetTokens: n }` | `{ [provider.id]: { chat_template_kwargs: { enable_thinking: true }, reasoning_budget: n } }` |
| ídem | `{ enabled: true }` sin presupuesto | `{ [provider.id]: { chat_template_kwargs: { enable_thinking: true } } }` |
| ídem | `{ enabled: false }` | `{ [provider.id]: { chat_template_kwargs: { enable_thinking: false } } }` |
| `openai-compatible`, estilo `"reasoning-effort"` (Kimi, DeepSeek, modelos tipo OpenAI) | `{ enabled: true, budgetTokens: n }` | `{ [provider.id]: { reasoningEffort: e } }`, `e` = `low` si n ≤ 1024, `medium` si n ≤ 4096, `high` si no |
| ídem | `{ enabled: true }` sin presupuesto | `{ [provider.id]: { reasoningEffort: "medium" } }` |
| ídem | `{ enabled: false }` | sin `providerOptions` |
| `openai-compatible` con estilo `"none"`, `ollama` | cualquiera | sin `providerOptions` |
| `anthropic` | `{ enabled: true, budgetTokens: n }` | `{ anthropic: { thinking: { type: "enabled", budgetTokens: n } } }` (sin presupuesto: n = 4096) |
| `anthropic` | `{ enabled: false }` | sin `providerOptions` |

`@ai-sdk/openai-compatible` copia al cuerpo de la petición toda llave de `providerOptions[<nombre del proveedor>]` que no conozca, y el nombre es `provider.id`; así llegan `chat_template_kwargs` y `reasoning_budget` tal como los pide NIM. El razonamiento que vuelve en `reasoning_content` llega como partes `reasoning-delta` y el ejecutor lo emite como `reasoning.delta`.

**Dónde se edita.** El diálogo «Ajustes» de la app (pie de la barra lateral, ticket 021) reemplaza al selector de modelo global: edita `defaultModel`, `providers[i].models` y `generation[modelKey(defaultModel)]` (incluido `thinkingStyle`, ticket 024) con `GET` + `PUT /api/config`.

**Esfuerzo (solo interfaz).** «Ajustes» ofrece presets que se guardan como `thinking`: Apagado = `{ enabled: false }`, Bajo = 1024, Medio = 4096, Alto = 16384 tokens de presupuesto, Personalizado = presupuesto libre. Un `thinking` cuyo presupuesto no coincide con un preset se muestra como Personalizado.

### 12.6 Memoria

`AppConfig.memory` (`config.json`, sin secretos; se edita con `PUT /api/config`):

| Campo | Default | Efecto |
| --- | --- | --- |
| `enabled` | `true` | `false`: `runTurn` no consolida y no hay llamada extra al modelo |
| `model` | — | `ModelRef` del consolidador; sin él se usa el modelo de la nota (S25) |
| `personaInGit` | `true` | `false`: `.notes-app/persona.md` va al `.gitignore` del vault y se escribe sin commitear |

### 12.7 Motor Claude Code

**Estado: implementado e integrado (tickets 041–048, 2026-12-03).** Interfaz corregida con el spike 041 (`docs/engine/claude-code-spike.md`, SDK 0.3.335). El principio está confirmado en S4 y S1 (corre en el host).

**Idea.** El diff es el disparador y Claude decide si responde. El ciclo del buddy no cambia (§9.4: commit del autosave, umbral, enfriamiento y portero opcional Laya, §16). Lo que cambia es quién piensa. Hoy `runTurn` llama a `streamText` con un `LanguageModel`. Con este cambio llama a un **motor** (`Engine`), y hay dos: el actual sobre el AI SDK y uno nuevo sobre el Claude Agent SDK. Todo lo demás del turno es común: el mutex, la copia en memoria (S12), la validación de las herramientas, el commit único y la consolidación.

#### 12.7.1 Configuración

Nuevo tipo de proveedor en `ProviderConfig` (§4):

```ts
z.object({
  id: ProviderId,
  kind: z.literal("claude-code"),
  // Sugerencias del selector; el campo de modelo acepta cualquier id o alias que acepte Claude Code.
  models: z.array(z.string().min(1).max(200)).max(100)
    .default(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]),
  effort: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  sessionIdleMinutes: z.number().int().min(1).max(240).default(15),
  maxSessions: z.number().int().min(1).max(10).default(3),
}).strict()
```

- **Binario.** El SDK trae su propio binario de Claude Code (dependencia opcional por plataforma) y lo usa por defecto; no depende del `claude` del `PATH`. Maca usa ese binario incluido, así la versión queda fijada con el SDK en `package.json`. La sesión es la misma: el binario lee la configuración de Claude Code del usuario. El `claude` del `PATH` solo sirve para la heurística de S27 (la persona tiene Claude Code instalado).
- En Ajustes (047) aparece como «Claude Code (tu suscripción)» y se puede elegir aunque `configured` sea false: se muestra un aviso permanente y el turno falla con `engine_unavailable`. Su esfuerzo se edita ahí y reemplaza a los parámetros de generación.
- No tiene `apiKeyEnv`. La credencial la resuelve Claude Code: su propia sesión o `ANTHROPIC_API_KEY` en el entorno del servidor (§12.3). Maca no lee ninguna de las dos.
- `GenerationParams` (§12.5) se ignora para `claude-code`: no hay `temperature` ni `topP`, y el razonamiento se controla con `effort`. `generationSettings` devuelve `{}` para este tipo.
- **Config por defecto (supuesto S27).** Si `config.json` no existe y el arranque encuentra `claude` en el `PATH`, se crean dos proveedores, `claude-code` (id `"claude"`) y `ollama`, con `defaultModel = { provider: "claude", model: "claude-sonnet-5-5" }`. Si no lo encuentra, todo queda como hoy (solo `ollama`). Un `config.json` existente no se migra solo. Se elige Sonnet porque el buddy despierta seguido y gasta menos cuota que Opus; la persona lo cambia en Ajustes.
- La autoría de los commits de IA sigue la regla de siempre (§9): `claude/claude-sonnet-5-5`.

#### 12.7.2 Interfaz del motor (`src/core/agent/engine.ts`)

`src/core/` define la interfaz y no importa el Agent SDK. El motor de Claude Code vive en `src/server/engines/claude-code.ts`, porque abre procesos.

```ts
import type { z } from "zod";
import type { ToolMode, TurnEvent } from "./events";
import type { Usage } from "../schemas";
import type { ToolHandlers } from "./tools";

export type EngineTurn = {
  turnId: string;
  notePath: string;           // normalizado; llave de la sesión
  mode: ToolMode;
  system: string;             // systemPrompt(mode, instructions, inherited) (§8)
  prompt: string;             // actionMessage(input, state) (§8)
  tools: ToolHandlers;        // ya filtradas por juego; ver 12.7.3
  maxSteps: number;           // config.maxAgentSteps
  signal?: AbortSignal;
  emit: (event: TurnEvent) => void; // solo text.delta, reasoning.delta, tool.call, tool.result, rate.wait
};

export type EngineTurnResult = {
  status: "ok" | "aborted";   // los fallos se lanzan como EngineError
  usage: Usage;
  requests: number;           // respuestas del modelo + reintentos por límite
};

export class EngineError extends Error {
  constructor(
    readonly code: "engine_unavailable" | "rate_limited" | "provider_error" | "model_unsupported" | "model_error",
    message: string,           // en español, sin credenciales ni cuerpos de petición
    readonly partial?: { usage: Usage; requests: number }, // lo gastado antes de fallar, si hubo un paso o una espera
  );
}

export interface Engine {
  readonly kind: ProviderConfig["kind"];
  /** Un turno con herramientas. Debe terminar o lanzar; nunca escribe a disco. */
  runTurn(turn: EngineTurn): Promise<EngineTurnResult>;
  /** Una llamada sin herramientas con salida validada por Zod (consolidación de memoria, §9.7). */
  complete<S extends z.ZodType>(args: {
    system: string; prompt: string; schema: S; signal?: AbortSignal;
  }): Promise<z.infer<S>>;
  /** Cierra sesiones y procesos. Lo llama el servidor al apagarse. */
  close(): Promise<void>;
}
```

- **`aiSdkEngine`** (`src/core/agent/engines/ai-sdk.ts`, ticket 043) envuelve el código de antes: `streamText` con `toAiSdkTools(turn.tools)`, `isStepCount(maxSteps)`, `toolCallConcurrency: 1`, `maxRetries: 0`, los eventos `text.delta`, `reasoning.delta` y `rate.wait`, y el manejo de 429 de §6, que traduce un `APICallError` a `EngineError` (`rate_limited` o `provider_error`, con el id del proveedor en el mensaje). Otra excepción durante el turno sale como `EngineError("model_error")` con su mensaje. En ambos casos el error lleva `partial` si hubo al menos un paso o una espera. Si un motor lanza algo que no es `EngineError`, `runTurn` lo vuelve `model_error` sin uso. `complete` usa `generateText` con `Output.object`. `close()` no hace nada. `kind` es el del proveedor, u `openai-compatible` si no hay proveedor (modelo simulado).
  ```ts
  export function aiSdkEngine(args: {
    model: LanguageModel;
    provider: ProviderConfig | undefined;   // generationSettings y mensajes de 429
    generation: GenerationParams | undefined;
    waits?: RateWaitSink;                   // el listener se instala solo durante runTurn
  }): Engine;
  ```
- **`runTurn` (§9.3)** recibe `engine: Engine` en lugar de `model: LanguageModel`. `memoryModel` pasa a ser `memoryEngine?: Engine`. La opción de prueba `buildTools` pasa a ser `toolHandlers?: typeof toolHandlers`.
- **`chooseModel`** (`src/server/context.ts`) pasa a ser `chooseEngine(context, settingsModel, input, waits) → { ref, engine }`. Para `claude-code` devolverá el motor compartido del proceso (045): un solo pool de sesiones por servidor, creado la primera vez que se usa; hasta entonces `resolveModel` lanza `engine_kind`. `context.makeModel`, el gancho de las pruebas, pasa a ser `context.makeEngine: (ref, input) => Engine | Promise<Engine>`; el modelo simulado (`MACA_TEST_MODEL=mock`) se envuelve con `aiSdkEngine` (`createMockEngine`).

#### 12.7.3 Herramientas compartidas (`src/core/agent/tools.ts`)

Hoy `buildTools` mezcla dos cosas: la lógica de cada herramienta y su envoltura del AI SDK. Se separan:

```ts
export type ToolHandler = {
  name: ToolName;
  description: string;                  // DESCRIPTIONS[name]
  schema: z.ZodObject<z.ZodRawShape>;   // toolSchemas[name] (§7)
  run(input: unknown, callId: string): unknown; // valida con schema, emite tool.call/tool.result, lanza ToolFailure
};
export type ToolHandlers = ToolHandler[];

export function toolHandlers(mode: ToolMode, state: TurnState, emit: Emit): ToolHandlers; // solo las de TOOLS_BY_MODE[mode]
export function toAiSdkTools(handlers: ToolHandlers): ToolSet;  // lo que hoy hace buildTools
export const buildTools = (mode: ToolMode, state: TurnState, emit: Emit) => toAiSdkTools(toolHandlers(mode, state, emit));
```

`run` es el único lugar que valida y aplica. Los dos motores lo llaman y ninguno toca `TurnState` por su cuenta. La lista de herramientas por juego (`TOOLS_BY_MODE`) sigue siendo la barrera del invariante del juego `comment`.

#### 12.7.4 Motor Claude Code (`src/server/engines/claude-code.ts`)

```ts
import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";

export function claudeCodeEngine(
  provider: Extract<ProviderConfig, { kind: "claude-code" }>,
  model: string,
  deps?: { query?: typeof query; now?: () => number; tmpDir?: string }, // inyectables para pruebas
): Engine;
```

**Una sesión por nota.** Un pool interno guarda `Map<string, Session>` con la llave `notePath`. Cada sesión es una sola llamada a `query()` en modo de entrada en streaming:

```ts
query({
  prompt: inbox,                 // AsyncIterable<SDKUserMessage>; un mensaje por turno
  options: {
    model,
    effort: provider.effort,
    systemPrompt: turn.system,   // string: reemplaza el prompt de Claude Code
    tools: [],                   // ninguna herramienta nativa (Read, Edit, Bash, WebFetch…)
    mcpServers: { maca: server },// createSdkMcpServer({ name: "maca", tools: [...] })
    allowedTools: ["mcp__maca__*"],
    permissionMode: "dontAsk",   // segunda barrera: nunca pregunta
    settingSources: [],          // no carga CLAUDE.md, hooks, skills ni plugins del usuario
    strictMcpConfig: true,       // no carga los conectores de claude.ai de la cuenta (041 §1)
    persistSession: false,       // no guarda la conversación (con el texto de la nota) en los proyectos de Claude Code
    cwd: sessionDir,             // carpeta vacía propia (os.tmpdir()/maca-claude/<hash>); nunca el vault
    includePartialMessages: true,// para text.delta
    env: engineEnv(),            // process.env sin ANTHROPIC_API_KEY si está vacía (046)
  },
})
```

**Aislamiento (041 §1).** Lo que quita las herramientas nativas es `tools: []`; `dontAsk` por sí solo **no** las niega (sin `tools: []`, `Read` se ejecutó). Sin `strictMcpConfig: true`, los conectores de claude.ai de la cuenta aparecen en `init.tools` aunque `allowedTools` no los permita. No se usa `canUseTool`: con `allowedTools` el SDK no lo consulta. En cada `init` el motor verifica que todas las herramientas empiecen con `mcp__maca__`; si no, cierra la sesión y lanza `EngineError("engine_unavailable")` con «aislamiento roto», en lugar de correr el turno.

Reglas de la sesión:

1. **Herramientas.** El servidor MCP `maca` registra las 8 herramientas de §7 con `tool(name, description, schema.shape, handler)`. El `handler` llama al `ToolHandlers` del **turno en curso** de esa sesión, en una ranura que se cambia en cada turno. Si la herramienta no está en el juego del turno, o no hay turno en curso, responde `{ isError: true, content: [{ type: "text", text: "tool_not_allowed: …" }] }` sin tocar nada. Un `ToolFailure` también vuelve como `isError: true` con su mensaje, igual que hoy, para que Claude corrija la cita. El handler nunca lanza: siempre devuelve `isError` explícito (041 §2), y el mensaje nunca lleva rutas ni credenciales.
2. **Llave de reciclado.** La sesión guarda `hash(turn.system)`. Si un turno llega con otro `system` (cambió el juego de herramientas, las instrucciones o el contexto heredado), la sesión se cierra (`close()`) y se abre una nueva. Así el prompt de sistema siempre corresponde al turno.
3. **Un turno = un mensaje.** `runTurn` empuja `{ type: "user", message: { role: "user", content: turn.prompt }, parent_tool_use_id: null }` al `inbox` y consume mensajes hasta el siguiente `SDKResultMessage`. Traducción a eventos de §6:
   - `stream_event` con `event.type: "content_block_delta"` y `event.delta.type: "text_delta"` → `text.delta` con `delta.text`. Se ignoran los `stream_event` con `parent_tool_use_id` distinto de `null`. El razonamiento no se emite: Claude Code no lo entrega legible.
   - Uso de `mcp__maca__<tool>` → `tool.call` y `tool.result`, emitidos por el handler (12.7.3).
   - `SDKResultMessage` con `subtype: "success"` → fin del turno. `usage` sale de `result.usage` (`input_tokens`, `output_tokens`). `requests` es el número de respuestas del modelo del turno: los `message.id` distintos de los `SDKAssistantMessage` sin `error` (con mensajes parciales, una respuesta llega en varios `SDKAssistantMessage`, uno por bloque). `total_cost_usd` se ignora: es una estimación y no aplica a la suscripción.
   - `SDKResultMessage` con `is_error: true`, o un `SDKAssistantMessage` con `error` → `EngineError` (ver 7). Ojo: un fallo de API llega como `subtype: "success"` **con** `is_error: true` (041 §3).
   - `init` se repite en cada turno; se usa solo para la verificación de aislamiento.
4. **Límite de pasos.** El handler cuenta las llamadas del turno. Al pasar de `maxSteps`, responde `isError: true` con «límite de pasos alcanzado» y el motor llama a `interrupt()`. El turno termina `ok` con lo que ya se aplicó.
5. **Abortar.** Si `signal` se aborta, el motor llama a `interrupt()` y espera el `result`, que llega con `subtype: "error_during_execution"` y `terminal_reason: "aborted_streaming"` (041 §5). Ese `result` **no** es error: el motor devuelve `status: "aborted"`. La sesión sigue viva. La copia en memoria del turno se descarta como en cualquier turno abortado (S12).
6. **Vida de la sesión.** Se cierra tras `sessionIdleMinutes` sin turnos. Con `maxSessions` abiertas, abrir otra cierra la menos usada. `Engine.close()` cierra todas. Un turno nunca espera a otra sesión: el mutex del repo (S9) ya serializa los turnos.
7. **Errores.** Un fallo se ve por tres lados (041 §3): `assistant.error`, un `result` con `is_error: true` y, al final, una excepción del iterador. Se clasifica por `assistant.error`, que es el único código estable, y todo el `for await` va dentro de `try/catch`. Mensajes fijos en español; el texto original va al log redactado (`redact`, §13):
   - `authentication_failed`, `oauth_org_not_allowed`, `account_on_hold`, `verification_required`, `cloud_credential_error`, o la excepción `ReferenceError` de binario ausente → `engine_unavailable`: «Claude Code no está disponible. Instálalo y corre `claude` una vez para iniciar sesión.»
   - `rate_limit`, `billing_error` → `rate_limited`: «Claude Code alcanzó tu límite de uso. Espera o cambia de modelo en Ajustes.» Sin reintento automático: el límite de una suscripción dura horas. (`rate_limit` no se pudo forzar en el spike.)
   - `model_not_found` → `model_unsupported`.
   - `overloaded`, `server_error`, `invalid_request`, `unknown`, `max_output_tokens`, o `is_error` sin `assistant.error` → `provider_error`.
   Tras un error la sesión se cierra; el siguiente turno abre una nueva.
8. **`complete`.** Es una llamada de un solo mensaje sin sesión: `query({ prompt: string, options: { …mismas restricciones, tools: [], mcpServers: {} } })`. El prompt pide JSON. El texto final se valida con `schema`; si no pasa, se reintenta una vez citando el error de Zod. Si vuelve a fallar, lanza `provider_error`.

#### 12.7.5 Estado del motor

`GET /api/providers` (§5) responde para `claude-code` con `{ id, kind, configured, models }`. `configured` sale de `claudeCodeStatus()` (`src/server/engines/claude-code.ts`): abre un `query` en streaming sin mensajes, llama a `accountInfo()` (~200 ms, no llama al modelo ni gasta cuota; 041 §4) y lo cierra. `configured = info.tokenSource !== "none" || (info.apiKeySource !== undefined && info.apiKeySource !== "none")`: con sesión de suscripción `tokenSource` no viene; con solo `ANTHROPIC_API_KEY`, `tokenSource` es `"none"` y `apiKeySource` es `"ANTHROPIC_API_KEY"` (046). `accountInfo()` no valida la key: una key inválida cuenta como configurada y el turno fallará con `engine_unavailable`. Un binario ausente (excepción) → `false`. El sondeo usa las mismas opciones de aislamiento que el motor (`tools: []`, `settingSources: []`, `strictMcpConfig: true`, `persistSession: false`). El resultado se guarda 60 s en caché. **Nunca** se devuelven ni se registran `email`, `organization` ni `subscriptionType`.

#### 12.7.6 Pruebas (criterios de aceptación)

| # | Criterio | Cómo |
| --- | --- | --- |
| E1 | El `.md` no cambia en un turno `think` con el motor Claude Code | La prueba del invariante (AC2b) se parametriza por motor. Con `deps.query` falso que intenta llamar `mcp__maca__replace` en una nota durante un turno `think`, el handler responde `tool_not_allowed`, el `.md` queda idéntico byte por byte y no hay commit con cambios al `.md` |
| E2 | No hay herramientas nativas, conectores ni configuración del usuario | El `query` falso recibe exactamente `tools: []`, `strictMcpConfig: true`, `settingSources: []`, `permissionMode: "dontAsk"`, `allowedTools: ["mcp__maca__*"]` y un `cwd` fuera del vault. Un `init` falso con una herramienta ajena (`Read` o `mcp__claude_ai_…`) cierra la sesión y el turno termina `engine_unavailable` sin llamar a ninguna herramienta |
| E3 | Una sesión por nota, reutilizada | Dos turnos seguidos en la misma nota → una sola llamada a `query` y dos mensajes en el `inbox`. Otra nota → otra llamada. Cambiar el juego de herramientas → la sesión anterior se cierra y se abre una nueva |
| E4 | Inactividad y límite de sesiones | Con `now` falso: tras `sessionIdleMinutes` la sesión se cierra. Con `maxSessions: 2` y tres notas, se cierra la menos usada |
| E5 | Abortar deja la sesión viva | Abortar a mitad de turno → `interrupt()` llamado; el `result` falso `error_during_execution` / `aborted_streaming` da turno `aborted`, no error; sin escritura a disco; el siguiente turno usa la misma sesión |
| E6 | Errores | Con la secuencia real de 041 §3 (`assistant.error`, `result` `success` con `is_error`, excepción al iterar): `authentication_failed` y `ReferenceError` → `engine_unavailable`; `rate_limit` → `rate_limited`; `model_not_found` → `model_unsupported`. En todos, un solo `turn.end` `error` y la sesión cerrada |
| E7 | Eventos | Un turno falso con texto en streaming y un `comment` produce `turn.start`, `text.delta`, `tool.call`, `comment.created`, `tool.result`, `usage`, `commit`, `turn.end` en ese orden |
| E8 | Motor del AI SDK sin cambios | La suite actual pasa sin modificar sus expectativas |
| E9 | Ninguna credencial en logs ni en la API | Con `ANTHROPIC_API_KEY=sk-test-SENTINEL` en el entorno, correr turnos (uno con error) y buscar `SENTINEL` como en AC11 → 0 apariciones |
| E10 | Prueba real opcional | Marcada `@claude-code`; se corre a mano en una máquina con Claude Code y sesión iniciada: un `think` sobre una nota de prueba deja 0 a 2 comentarios y ningún cambio al `.md` |

#### 12.7.7 Resuelto por el spike 041

Los puntos abiertos se respondieron con el SDK real; el detalle y la salida literal están en `docs/engine/claude-code-spike.md`. Queda sin probar: el valor `rate_limit` (no se puede forzar), `accountInfo()` con `ANTHROPIC_API_KEY` y el binario incluido del SDK con la sesión del host (el spike usó el `claude` del host). Los dos últimos se verifican en 046 y en E10.

**Fuera de esta sección:** el servidor MCP **externo** (§17).

## 13. Seguridad y secretos

- **Keys solo en el entorno** del proceso (`.env` junto a `docker-compose.yml` o `.env.local` en desarrollo, ambos ignorados por git). `config.json` solo guarda el *nombre* de la variable (`apiKeyEnv`). Nunca en `config.json` (rechazado por `.strict()`), `settings.json`, el repo de notas, logs, commits ni respuestas de la API.
- El logger del servidor pasa todo por una función `redact()` que reemplaza los valores de las variables `*_API_KEY` presentes en el entorno.
- Los mensajes de error de proveedores se registran sin headers ni cuerpo de la petición.
- El servidor escucha solo en `127.0.0.1` por defecto (en el host, `pnpm start` y `pnpm dev` pasan `-H 127.0.0.1`; `next start` sin `-H` escucharía en todas las interfaces); en Docker escucha en `0.0.0.0` dentro del contenedor, pero `docker-compose.yml` publica el puerto solo en `127.0.0.1:3000`. Exponerlo a la red es fuera del MVP (no hay autenticación).
- **Acceso remoto por Tailscale (S32).** La única forma soportada de usar Maca desde otro dispositivo es `tailscale serve --bg 3000`, que publica `127.0.0.1:3000` solo dentro de tu tailnet con HTTPS. Nunca `tailscale funnel` ni `-H 0.0.0.0`: Maca no tiene autenticación. Desde otra máquina del tailnet, el MCP de §17 corre allí con `MACA_URL=https://<máquina>.<tailnet>.ts.net`.
- Todo SVG de la IA se sanitiza al guardar y al servir (sección 11).
- **Lienzo HTML (S33, ticket 061).** El HTML de la IA se muestra solo dentro del iframe aislado de §11.3: `sandbox="allow-scripts"`, sin `allow-same-origin` ni `allow-top-navigation`, con CSP sin red. Nunca se inserta en el DOM de Maca.
- El markdown de la vista previa se renderiza sin HTML crudo, con estas excepciones: `<u>…</u>` (subrayado, ticket 023) y, con el `style` exacto de la paleta fija de `src/app/(ui)/paleta-texto.ts`, `<mark style="background-color:#RRGGBB">` y `<span style="color:#RRGGBB">` (S35, ticket 062). Cualquier otro `style` se descarta. El HTML se parsea con `rehype-raw` y pasa por `rehype-sanitize` con una lista blanca que agrega `u`, `mark` y `span` a los elementos del markdown; ningún otro atributo de HTML crudo sobrevive. `img` se quita del esquema (ni HTML ni `![](url)`): una imagen externa haría una petición de red al abrir la nota.
- Rutas validadas contra traversal (`..`, rutas absolutas, symlinks que salgan del repo: se resuelve `realpath` y se exige que quede dentro de `MACA_VAULT_DIR`).

## 14. Plan de pruebas

Vitest para núcleo y API (repos git temporales reales, sin mocks de git). El modelo se reemplaza por un modelo simulado del AI SDK (`ai/test`) que emite llamadas de herramientas predefinidas. Playwright para los criterios que dependen de la interfaz.

### 14.1 Por criterio de aceptación

| # | Criterio | Prueba | Tipo |
| --- | --- | --- | --- |
| AC1 | Crear nota genera `.md` y commit del usuario | `POST /api/notes` → existe el archivo, `git log -1` tiene autor usuario y solo ese archivo | API |
| AC2 | Un turno `think` no cambia un byte del `.md` | Modelo simulado que intenta llamar `replace` (no registrada) y llama `comment` 2 veces → `sha256` del `.md` igual antes y después, `git status --porcelain` vacío tras el commit, el commit no toca el `.md`. **Esta prueba no se borra.** | API (invariante) |
| AC2b | Barrera de invariante | Ejecutor de turno con herramientas de edición inyectadas a la fuerza en el juego `comment` → `invariant_violation`, sin commit | Núcleo |
| AC3 | Subrayado sobre el texto exacto y clic abre el hilo | Nota con comentario → el elemento decorado contiene exactamente `exact`; clic → panel con el hilo | E2E |
| AC4 | Editar sin borrar mantiene el ancla; borrar la deja huérfana | Tabla de 10.4 completa en `anchoring.test.ts` + flujo API: editar → autosave → comentario `open` con ancla actualizada; borrar → `orphaned` y visible en el panel | Núcleo + API + E2E |
| AC5 | Edición de IA = un commit con autor de IA y solo líneas cambiadas | Modelo simulado con un `replace` en un turno `ask` → exactamente 1 commit nuevo, autor `ai@local`, `git diff --numstat` muestra solo la línea tocada | API |
| AC6 | Revertir deja la nota como antes sin perder ediciones posteriores en otras partes | Commit IA en párrafo A → usuario edita párrafo C → revert → A como antes, C conservado. Variante con conflicto → 409 y repo limpio | API |
| AC7 | `replace` con texto ausente o repetido falla sin tocar el archivo | `edit-ops.test.ts`: 0 y 2 ocurrencias → error, contenido idéntico. API: turno cuyo único `replace` falla → `noop`, sin commit | Núcleo + API |
| AC8 | "Dibuja" muestra un lienzo cuyo script corre (S33, ticket 061) | API: turno con `canvas` → archivo en `.meta/drawings/` con extensión `.html` y entrada en `drawings.json` con `format: "html"`. E2E: pedir «dibuja» con el modelo simulado → el texto que cambia el script aparece dentro del iframe | API + E2E |
| AC9 | SVG con `<script>` u `onload` se sanitiza al guardar y mostrar | `svg-sanitize.test.ts` con corpus de vectores (`script`, `onload`, `foreignObject`, `href="javascript:"`, `use`, `style`, entidades) → ninguno sobrevive. API: el archivo guardado no los contiene; `GET` los vuelve a sanitizar aunque se escriban a mano en disco | Núcleo + API |
| AC10 | Mismo flujo con modelo en la nube y Ollama sin tocar código | Prueba parametrizada sobre el registro: un proveedor `openai-compatible` y uno `ollama` resuelven a modelos válidos y el mismo turno simulado pasa por ambos caminos. Prueba real opcional con Ollama marcada `@ollama` (se corre a mano o en una máquina con Ollama) | Núcleo + manual |
| AC11 | Keys fuera del repo de notas y de logs | Con un proveedor `openai-compatible` cuyo `apiKeyEnv` vale `sk-test-SENTINEL`: correr turnos (incluido uno que falla en el proveedor) y buscar `SENTINEL` en todo el repo de notas (incluido `.git`), en la salida capturada del logger y en respuestas de la API → 0 apariciones. `PUT /api/config` con `apiKey` → 400 | API |
| AC12 | El lienzo HTML no obtiene acceso a Maca (S33) | Script del lienzo que intenta `fetch`, leer `parent.document` y `document.cookie` no logra ninguno. E2E: el iframe no tiene `allow-same-origin` y el CSP está en el `srcdoc`. Un `postMessage` de altura que no viene del iframe se ignora | Núcleo + E2E |
| AC13 | Haiku decide, el tope de modelo se respeta y `buddy.reading` va antes del turno (S34) | Router falso y reloj falso: 6 s sin escribir disparan el aviso; escribir a los 5 s lo pospone; el autosave a git sigue en 30 s. `haikuRouter` con motor falso: salida válida → decisión con `model`; inválida o error → calla con razón. Con `maxModel: "sonnet"` y `model: "opus"` → `claude/claude-sonnet-5-5` y decisión `tope: sonnet`. `buddy.reading` se publica antes de `turn.start` y no se publica si calla por las reglas de silencio. E2E: el control de Ajustes a Opus muestra la advertencia y guarda `router.maxModel: "opus"` | API + E2E |
| AC14 | Editor visual sin barra fija (S35) | `formato-editor`: aplicar y quitar cada formato produce la sintaxis de §2; aplicar color dos veces reemplaza el color. Con el cursor fuera, `**hola**` se ve sin asteriscos. El sanitizador acepta `<span style="color:#…">` de la paleta y descarta `style="color:red;position:fixed"` y `<script>`. Las pruebas de anclaje de comentarios siguen en verde sin cambios. E2E: seleccionar texto, «Subrayado» y «Color» guardan `<u>` y `<span style="color:…">` en el `.md`; no hay barra de formato fija | Núcleo + E2E |

### 14.2 Otras pruebas del núcleo

- `paths.test.ts`: traversal, rutas absolutas, symlink fuera del repo, NFC.
- `edit-ops.test.ts`: cada operación, `no_change`, preservación de `\r\n` y salto final, inserciones al inicio y final.
- `notes-repo.test.ts`: crear/renombrar/borrar mueve `.meta/`; autosave agrupa; mutex rechaza turnos concurrentes; `repo_busy`.
- `schemas.test.ts`: los JSON de ejemplo de esta especificación validan; `config` con llaves extra falla.
- `import-boundary.test.ts`: `src/core/` no importa `next`, `react` ni `@/app`.

### 14.3 Comandos

- `pnpm test` → Vitest (núcleo + API). Debe pasar en `main` siempre.
- `pnpm typecheck` → `tsc --noEmit`.
- `pnpm e2e` → Playwright (no bloquea `main` en el MVP, pero se corre antes de cerrar la fase 2).

## 15. Plan de tickets para la fase 2

Orden propuesto. El núcleo va primero y en serie (regla de `CLAUDE.md`); la interfaz puede ir en paralelo una vez que existe la API. Cada ticket se escribirá en `tasks/NNN-slug.md` con la plantilla de `CLAUDE.md`.

| # | Ticket | Modelo inicial | Depende de | Paralelo con |
| --- | --- | --- | --- | --- |
| 001 | Andamiaje: Next.js, TS strict, Vitest, Tailwind, scripts `test`/`typecheck`, prueba de frontera de imports | Haiku | — | — |
| 002 | `schemas.ts` y `paths.ts` con pruebas | Haiku | 001 | — |
| 003 | `anchoring.ts` con la tabla de 10.4 | Sonnet (algoritmo con decisiones locales) | 002 | 004, 007 |
| 004 | `edit-ops.ts` | Haiku | 002 | 003, 007 |
| 005 | `notes-repo.ts`: fs, git, mutex, autosave, revert | Sonnet | 002 | 007 |
| 006 | `comments-store.ts` y `drawings-store.ts` con reanclaje en commit | Sonnet | 003, 005 | — |
| 007 | `svg-sanitize.ts` con corpus de vectores | Haiku | 002 | 003, 004, 005 |
| 008 | `providers.ts` (openai-compatible, Ollama, Anthropic opcional) y redacción de logs | Haiku | 002 | 003–007 |
| 009 | Agente: `tools.ts`, `prompts.ts`, `turn.ts` con modelo simulado | Opus (transversal, núcleo) | 004, 006, 007, 008 | — |
| 010 | Rutas API y SSE (sección 5 y 6) | Sonnet | 009 | — |
| 011 | UI: lista de notas, editor CodeMirror, vista previa, autosave | Sonnet | 010 | 013 |
| 012 | UI: subrayados, panel de hilos, acciones sobre selección | Sonnet | 011 | — |
| 013 | UI: historial, diff y revertir | Haiku | 010 | 011 |
| 014 | UI: dibujos animados | Sonnet | 012 | 015 |
| 015 | UI: settings por nota, selector de modelo, contador de tokens | Haiku | 011 | 014 |
| 016 | E2E de AC3, AC4, AC8 | Sonnet | 012, 014 | 017 |
| 017 | `Dockerfile`, `docker-compose.yml`, `.env.example`, README de arranque | Haiku | 010 | 011–016 |

**Iteración MVP 2 (2026-12-01).** Tras la primera prueba de Fernando.

| # | Ticket | Modelo inicial | Depende de | Paralelo con |
| --- | --- | --- | --- | --- |
| 020 | Parámetros de generación y razonamiento: esquemas, `generation.ts`, `turn.ts`, evento `reasoning.delta` | Sonnet (toca el ejecutor del agente) | — | 022 |
| 021 | UI: «Ajustes» de la app (modelo, esfuerzo de razonamiento, avanzado) y razonamiento visible | Sonnet | 020 | 023 |
| 022 | Comandos de formato Markdown puros sobre `EditorState` | Haiku | — | 020 |
| 023 | UI: barra de formato (retirada en 062, S35), atajos, títulos con tamaño en el editor y `<u>` en la vista previa | Sonnet | 022 | 021 |

La interfaz (011–015) sigue `docs/diseno/guia-febacode.md`.

**Iteración buddy (propuesta 2026-12-01, pendiente de aprobar).** Tono, carpetas con memoria y router de decisiones con Laya. Plan, supuestos S18–S26 y riesgos en `docs/plan-buddy.md`; los supuestos pasan a §1 cuando Fernando los confirme.

| # | Ticket | Modelo inicial | Depende de | Paralelo con |
| --- | --- | --- | --- | --- |
| 027 | Mover los prompts a archivos `.md` sin cambiar el texto | Haiku | — | 030, 032, 035 |
| 028 | Reescribir el comportamiento y set de evaluación de tono | Opus (redacción y criterio) | 027 | 036, 037 |
| 029 | Acción única `think` («Pensar conmigo») | Sonnet | 028 | 033 |
| 030 | `context-files.ts`: contexto heredado con tope | Haiku | — | 027, 032, 035 |
| 031 | Inyectar el contexto en el turno y evento `context.loaded` | Sonnet | 027, 030 | 036, 037 |
| 032 | Formato de memoria y operaciones ADD/UPDATE/DELETE | Haiku | — | 027, 030, 035 |
| 033 | Consolidador de memoria con commit `maca: memoria` | Opus (flujo de commits) | 031, 032 | 029 |
| 034 | UI: contexto de carpeta y memoria | Sonnet | 031, 033 | 038 |
| 035 | Spike de Laya y Jev | Sonnet | — | 027, 030, 032 |
| 036 | Servicio `laya` en Docker Compose (perfil `buddy`) | Haiku | 035 | 028, 031, 037 |
| 037 | `DecisionRouter` con clientes Laya y Jev | Sonnet | 035 | 028, 031, 036 |
| 038 | Disparo por diff: autosave → router → turno `think` | Opus (transversal) | 029, 031, 037 | 034 |
| 039 | Registro de decisiones y exportación para `fit` | Sonnet | 038 | 040 |
| 040 | UI de la proactividad | Sonnet | 038 | 039 |

**Motor Claude Code (2026-12-03).** Implementa §12.7. Tickets en `tasks/041` a `tasks/048`. El núcleo (043 y 045) va en serie.

| # | Ticket | Modelo inicial | Depende de | Paralelo con |
| --- | --- | --- | --- | --- |
| 041 | Spike del Claude Agent SDK (§12.7.7) | Sonnet | — | 042, 044 |
| 042 | Separar la lógica de las herramientas de su envoltura del AI SDK | Haiku | — | 041, 044 |
| 043 | Interfaz `Engine` y motor del AI SDK | Opus (transversal, flujo de commits) | 042 | 041 |
| 044 | Proveedor `claude-code` en la config (S27) | Haiku | — | 041, 042 |
| 045 | Motor Claude Code | Opus (módulo nuevo, invariante) | 041, 042, 043, 044 | 048 |
| 046 | Conectar el motor al servidor y `GET /api/providers` | Sonnet | 045 | 048 |
| 047 | Ajustes: proveedor Claude Code | Sonnet | 046 | 048 |
| 048 | README: correr en el host con Claude Code | Haiku | 044 | 045, 046, 047 |

**MCP externo (propuesta 2026-12-03).** Implementa §17. Tickets en `tasks/049` a `tasks/053`. Supuestos S28–S31 confirmados el 2026-12-03.

| # | Ticket | Modelo inicial | Depende de | Paralelo con |
| --- | --- | --- | --- | --- |
| 049 | `applyExternal` y `commitTurnState` | Opus (flujo de commits, invariante) | — | 050, 052 |
| 050 | `searchNotes` | Haiku | — | 049, 052 |
| 051 | API del agente `/api/agent/*` con guardia de origen | Sonnet | 049, 050 | 052 |
| 052 | Servidor MCP por stdio | Sonnet | — (contrato de §17.4) | 049, 050, 051 |
| 053 | README: conectar Claude al MCP | Haiku | 052 | — |

## 16. Router del buddy

`src/core/router/` es un portero: decide si Maca interviene tras una pausa de escritura. Sin router (`kind: "off"`), el buddy corre `think` y el modelo decide si comenta (S32). Con router y decisión de intervenir, el buddy corre un turno `think` con `hint: how` y con el modelo que el portero elige. Cuándo se llama y qué pasa después lo decide el buddy (§9.4): 6 s sin escribir (`onUserIdle`), sin turno en curso, con 40 caracteres cambiados o más y fuera del enfriamiento de 10 minutos por nota.

- **Default (S34).** `kind: "haiku"`: el portero es Haiku. Un `config.json` existente no se reescribe: si ya trae `router.kind`, ese valor manda; si no trae `router`, aplica el default. Para apagarlo: `"router": { "kind": "off" }` en `config.json`.
- **Interfaz.** `DecisionRouter { name, decide(input, signal?) }` con `RouterInput { diff, persona, memoria, notePath }` y `RouterDecision { intervene, how, confidence, route, reason, raw?, model? }`. `how` es `explicar | cuestionar | dibujar | sugerir | callar` (`dibujar` significa crear un lienzo, S33). `model` es `haiku | sonnet | opus` y lo llena `haikuRouter`; `route` solo lo llenan laya y jev.
- **haikuRouter.** Usa el proveedor `claude-code` de la config con el modelo `claude-haiku-5-5`, sin herramientas, y valida la salida con Zod:

  ```ts
  { intervene: boolean, how: BuddyHow, model: "haiku" | "sonnet" | "opus", confidence: number (0..1), reason: string (1..300) }
  ```

  Sin proveedor `claude-code`, `routerFromConfig` devuelve `null` (el buddy cae al modo sin router). No necesita `MACA_ROUTER_URL`. Salida inválida o error → `intervene: false`, `how: "callar"` y un `reason` explicativo.
- **Prompt.** `src/core/router/portero.md`. Cuándo intervenir: preguntas o pedidos escritos a Maca en la nota siempre intervienen; cambios de tipeo, listas sin terminar o texto en curso, callar. Cuándo escalar: haiku para respuestas cortas o simples; sonnet por defecto; opus si y solo si la tarea de verdad lo amerita (razonamiento largo de varios pasos, matemática o técnica difícil donde sonnet probablemente falle) y el tope lo permite. Ante la duda, sonnet. El prompt recibe el tope y el portero no lo pasa.
- **Tope (`maxModel`).** `RouterConfig.maxModel: "haiku" | "sonnet" | "opus"`, default `"sonnet"`. Si el portero devuelve un modelo por encima del tope, se usa el tope y la decisión registra la razón `tope: <modelo>`.
- **Modelo del turno.** El turno `think` usa `claude/claude-haiku-5-5`, `claude/claude-sonnet-5-5` o `claude/claude-opus-5-5` según `model`; sin `model`, el modelo de siempre. `runThink` recibe el `ModelRef` aparte del `TurnRequest` (la API pública no cambia).
- **Interfaz (S34).** Ajustes, pestaña Modelo: «Modelo más inteligente que Maca puede usar sola», un control deslizante de tres niveles (Haiku · Sonnet · Opus) que muestra el nivel como un termómetro. Al elegir Opus aparece la advertencia «Opus gasta mucha más cuota de tu suscripción. Maca solo lo usará cuando la tarea de verdad lo amerite.». El control guarda `router.maxModel` con `PUT /api/config`. Es el único control del router en la interfaz; `kind` sigue solo en `config.json`.
- **Otras implementaciones (laya y jev).** `layaRouter` (key opcional) y `jevRouter` (key obligatoria) comparten cliente HTTP: `POST {url}/v1/systemone` con `{ state, questions }` y `Authorization: Bearer <key>` solo si hay clave. Esquemas de petición y respuesta en `docs/router/laya-spike.md` §6. El cliente de Jev sigue el protocolo documentado y solo se probó con `fetch` falso (el spike no tuvo clave real). `state` sale de `buildState` (diff recortado conservando el inicio, máx. 6000 caracteres, más persona y memoria). `questions` sale de `buddyQuestions()` (`intervenir`: `noul`; `como`: `choice`).
- **Respuesta validada con Zod (laya y jev).** `{ answers: { intervenir: { type: "noul", noul, ... }, como: { type: "choice", choice, probabilities, answer_confidence?, abstain?, route?, prediction_set? } } }`. El encoder de `laya-serve` no devuelve `abstain`, `route` ni `prediction_set`: son opcionales.
- **Silencio por defecto (laya y jev).** Error de red, HTTP no 2xx, JSON o esquema inválido, `timeoutMs` vencido (default 3000), `abstain: true` o `route: "review"` (en cualquiera de las dos respuestas) dan `intervene: false`, `how: "callar"` y un `reason` explicativo.
- **Regla de decisión (laya y jev).** `intervene` es true solo si `como.choice` es una de las cinco claves y no es `callar`, **y** `como.answer_confidence >= threshold` (default 0.6), **y** no hay `abstain` ni `route: "review"`. Sin `answer_confidence`, calla. `noul` de `intervenir` queda en `confidence` como señal secundaria, sin umbral. El umbral es un punto de partida conservador, no está calibrado. Con haiku, `intervene` es la salida validada tal cual; `threshold` no aplica.
- **Config.** `AppConfig.router = { kind: "off" | "haiku" | "laya" | "jev" (default "haiku"), maxModel (default "sonnet"), threshold: 0.5–0.99 (default 0.6), timeoutMs? }`. URL y key de laya y jev salen de `MACA_ROUTER_URL` y `MACA_ROUTER_KEY`, nunca del config. `routerFromConfig` devuelve `null` si está apagado, si `haiku` no tiene proveedor `claude-code`, si falta la URL (laya, jev), o si falta la key con `jev`. `kind` se configura solo en `config.json`.
- **Proactividad.** No hay `AppConfig.buddy` (S32): el buddy está siempre activo y el enfriamiento de 10 minutos por nota es una constante. Con router, el buddy publica `buddy.reading` antes de decidir (§6). Las decisiones llegan a la interfaz por `GET /api/buddy/events?path=` (§9.4).
- **Secretos.** La key no sale en logs, en `reason` ni en `raw` (`redact`).

## 17. MCP externo

**Estado: implementado e integrado (tickets 049–053).** Supuestos S28–S31 confirmados por Fernando el 2026-12-03. X8 pasó el 2026-12-03 con Claude Code real: comentario con autor `claude-externo` y, en una nota que entonces no permitía editar, la edición se negó sin tocar el `.md` (antes de S29).

**Idea.** Es el otro sentido de §12.7: que Claude, desde cualquier lado (Claude Code en otra carpeta, Claude Desktop), lea y escriba en tu libreta. Maca expone un servidor MCP local. El agente usa su propia suscripción y Maca no llama a ningún modelo para esto.

### 17.1 Supuestos

| # | Pregunta | Decisión (supuesto) | Por qué |
| --- | --- | --- | --- |
| S28 | ¿Cómo se conecta el agente? | Servidor MCP por **stdio** (`pnpm mcp`), que el agente lanza como proceso hijo. No habla con el vault: llama a la API HTTP de Maca en `MACA_URL` (default `http://127.0.0.1:3000`). Si Maca no está corriendo, cada herramienta responde con un error que lo dice. | El servidor de Maca es el único que escribe en el vault (mutex S9, autosave, commits). Abrir el vault desde un segundo proceso rompería esa garantía. |
| S29 | ¿Qué puede hacer el agente? | Leer, buscar, comentar, responder hilos, crear notas y **editar cualquier nota**, con el juego de herramientas `write` (§7.3). No borra, no renombra, no revierte y no toca la config, la memoria ni los ajustes de las notas. | Lo destructivo se queda en la interfaz. Un turno que Maca inicia por su cuenta sigue sin cambiar el `.md`; el agente externo es otro actor y sí puede editar. |
| S30 | ¿Con qué autor? | Cada escritura es un commit propio con autor `<MACA_AGENT_NAME> <ai@local>` (default `claude-externo`), igual que un turno de IA (§9). Se revierte con un clic como cualquier turno. | Que el historial distinga al agente de ti y del agente interno. |
| S31 | ¿Quién puede llamar la API del agente? | Las rutas `/api/agent/*` exigen el header `X-Maca-Agent: <nombre>` (mismo patrón que `MACA_AGENT_NAME`) y rechazan con 403 toda petición que traiga un header `Origin`. Sin token: el servidor solo escucha en `127.0.0.1` (§13). | El header propio obliga a un preflight CORS que el servidor no aprueba, así que una página web abierta en el navegador no puede llamar estas rutas. Un proceso local ya tiene acceso al vault de todos modos. |

### 17.2 Operación externa (`src/core/agent/external.ts`)

Un turno sin modelo: misma copia en memoria (S12), mismas herramientas (`toolHandlers`, §12.7.3) y mismo commit que `runTurn`.

```ts
export type ExternalOp =
  | { tool: "comment"; input: z.infer<typeof toolSchemas.comment> }
  | { tool: "reply_comment"; input: z.infer<typeof toolSchemas.reply_comment> }
  | { tool: "replace" | "insert_after" | "insert_before" | "delete"; input: /* esquema de §7 de esa herramienta */ };

export type ExternalResult =
  | { ok: true; sha: string; output: unknown }      // output = lo que devolvió la herramienta (p. ej. { id } de comment)
  | { ok: false; code: string; message: string };   // tool_not_allowed, quote_not_found, quote_ambiguous, comment_not_found, invalid_input, invariant_violation, note_not_found

export async function applyExternal(args: {
  repo: NotesRepo;
  path: string;
  op: ExternalOp;
  agent: string;             // ya validado; autor del commit
}): Promise<ExternalResult>;
```

- Corre dentro de `repo.withLock(fn, { wait: true })`, después de `flushUserChanges()`, igual que un turno. Si hay un turno en curso, espera al mutex (no falla con `turn_in_progress`). Sin `wait`, `withLock` sigue lanzando `turn_in_progress`.
- El juego de herramientas es fijo, `write` (S29): `toolHandlers("write", …)`. No lee `settings.json` de la nota; cualquier nota se puede editar.
- Escribe y commitea con la misma función que `runTurn`: se extrae de `turn.ts` a `commitTurnState(repo, { path, state, loaded, mode, author, message, signal? })`, con la misma barrera del invariante. `mode` es el `ToolMode` del turno (el agente externo usa `write`); `author` es un `Person`; devuelve `{ sha: null }` sin herramientas con efecto o con `signal` abortado antes del commit. Mensaje del commit: `maca(<agent>): <tool> en <path>`.
- Una falla de la herramienta no escribe nada y no hace commit. Si git no ve cambios, `{ ok: false, code: "no_change" }`. Una ruta inválida lanza `InvalidPathError` (la ruta HTTP la traduce).
- `createNoteAsAgent(repo, path, content, agent)` crea una nota con commit del agente (`maca(<agent>): crea <path>`, vía `repo.createNote(path, content, { author, message })`); lanza `RepoError("note_exists")` (409) si ya existe.

### 17.3 Búsqueda (`src/core/search.ts`)

```ts
export type SearchHit = { path: string; line: number; snippet: string };
export async function searchNotes(repo: NotesRepo, query: string, opts?: { limit?: number }): Promise<SearchHit[]>;
```

Busca la subcadena en el texto de todas las notas `.md` del vault, sin distinguir mayúsculas ni acentos (normalización NFD sin marcas diacríticas). Ignora `.meta/`, `.notes-app/` y `.git/`. Una entrada por línea que coincide, hasta `limit` (default 30, máx. 100), ordenadas por ruta y línea. `snippet`: la línea recortada a 200 caracteres alrededor de la coincidencia. Consulta vacía o de más de 200 caracteres → `[]`.

### 17.4 API del agente

Todas exigen `X-Maca-Agent` y rechazan `Origin` (S31). Errores con el formato de §5 (`{ error: { code, message } }`).

| Ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `GET /api/agent/notes` | — | `{ notes: { path, updatedAt }[] }` |
| `GET /api/agent/note?path=` | — | `{ path, content, comments: { id, kind, quote, status, thread: { author, body }[] }[] }` (solo `open` y `orphaned`) |
| `GET /api/agent/search?q=&limit=` | — | `{ hits: SearchHit[] }` |
| `POST /api/agent/op?path=` | `ExternalOp` | 200 `{ sha, output }`; 422 con el `code` de `ExternalResult` si la herramienta falla; 404 `note_not_found` |
| `POST /api/agent/notes` | `{ path, content }` | 201 `{ path, sha }`; 409 `note_exists` |

Validación con Zod en cada ruta. El cuerpo de `op` se valida con los esquemas de §7.

### 17.5 Servidor MCP (`src/mcp/`)

`pnpm mcp` (`tsx src/mcp/main.ts`) levanta un servidor MCP por stdio con `@modelcontextprotocol/sdk` (pasa a `dependencies`). Nombre del servidor: `maca-libreta`. Herramientas, con descripciones en español:

| Herramienta | Llama a | Notas |
| --- | --- | --- |
| `listar_notas` | `GET /api/agent/notes` | Filtro opcional `carpeta` (prefijo), aplicado en el cliente |
| `leer_nota` | `GET /api/agent/note` | Devuelve el texto y los comentarios abiertos |
| `buscar` | `GET /api/agent/search` | |
| `comentar` | `POST /api/agent/op` (`comment`) | `cita` literal y única, `tipo`, `texto` |
| `responder` | `POST /api/agent/op` (`reply_comment`) | |
| `editar` | `POST /api/agent/op` (`replace`, `insert_after`, `insert_before`, `delete`) | Edita cualquier nota |
| `crear_nota` | `POST /api/agent/notes` | |

- Cliente HTTP en `src/mcp/client.ts`, con `fetch` inyectable. Valida cada respuesta con Zod.
- Errores: respuesta MCP con `isError: true` y un texto en español. Si Maca no responde: «Maca no está corriendo en <MACA_URL>. Ábrela con `pnpm start`.» Una respuesta 422 se pasa tal cual (`quote_not_found: …`) para que el agente corrija la cita.
- `MACA_AGENT_NAME` se valida al arrancar (`^[a-z0-9][a-z0-9-]{0,31}$`). Si no es válido, el proceso termina con un mensaje claro.
- No escribe nada en stdout fuera del protocolo. Los logs van a stderr.

### 17.6 Criterios de aceptación

| # | Criterio | Cómo |
| --- | --- | --- |
| X1 | Edición externa en cualquier nota | `applyExternal` con `replace` sobre una nota cualquiera → un commit del agente con el cambio y el `.md` actualizado. Vale también por la API (`POST /api/agent/op` → 200) |
| X2 | Comentario externo | `comment` con cita válida → un commit con autor `<agent> <ai@local>` que solo toca `comments.json`; el comentario aparece en `GET /api/note` |
| X3 | Revertir una edición externa | `replace` por el agente → un commit revertible con `POST /api/revert` |
| X4 | Mutex | Una operación externa durante un turno en curso espera a que termine y luego se aplica |
| X5 | Guardia de origen | Sin `X-Maca-Agent` → 403; con `Origin` → 403 |
| X6 | Búsqueda | Sin distinguir mayúsculas ni acentos; ignora `.meta/`; respeta `limit` |
| X7 | MCP de punta a punta | Con un cliente MCP real (`@modelcontextprotocol/sdk` Client + transporte en memoria) contra el servidor MCP y un `fetch` falso: listar, leer, comentar; un 422 llega como `isError` con el mismo texto; con `fetch` que falla, el mensaje de «Maca no está corriendo» |
| X8 | Prueba real opcional | Marcada `@mcp`: con Maca corriendo, `claude mcp add` y un pedido a Claude Code («comenta la nota X») deja un comentario con autor `claude-externo` |
