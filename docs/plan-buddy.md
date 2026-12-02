# Plan: Maca como buddy (tono, carpetas con memoria, router Laya)

**Fecha:** 2026-12-01 · **Estado:** propuesta, pendiente de revisión de Fernando · **Tickets:** 027–040

Este plan no trae código. Define tres metas, los supuestos que hay que confirmar y el orden de los tickets. Cuando Fernando lo apruebe, el líder copia los supuestos confirmados a `SPEC.md` §1 y la tabla de tickets a `SPEC.md` §15 antes de lanzar workers.

## Las tres metas

1. **Tono.** Maca deja de sonar fría: explica directo cuando hace falta, pregunta solo cuando la decisión es de la persona y responde a lo que la persona pensó, no a una plantilla.
2. **Carpetas con memoria.** Cada carpeta del vault guarda su propio contexto (lo que escribe la persona) y su propia memoria (lo que aprende Maca), heredados de la raíz hacia abajo, y cada aprendizaje queda en su propio commit.
3. **Router de decisiones.** Un modelo pequeño y local (Laya multilingüe) decide, ante cada cambio que la persona guarda, si Maca interviene o se calla, y cómo. Jev queda como alternativa intercambiable.

El orden importa: la acción única de la meta 1 es la que el router dispara, y el índice de memoria de la meta 2 es lo que el router lee. Por eso van en ese orden, aunque partes de 1 y 2 pueden correr en paralelo.

## Meta 1: tono y una sola acción

### Diagnóstico

- `src/core/agent/prompts.ts:62` dice «Pregunta antes de responder. Prefiere una buena pregunta a una explicación larga.» Es una regla fija: convierte cada pedido de explicación en un examen.
- Los botones Explicar, Cuestionar, Profundizar y Dibujar (`MenuSeleccion.tsx`, y sus mensajes fijos en `prompts.ts:128-135`) obligan a la persona a elegir la intención antes de saber qué necesita. El modelo recibe una orden («Cuestiona este pasaje») en vez de una situación.
- «No elogies por cortesía» está bien, pero sin una regla positiva el resultado es seco. vibe-wise (MIT, `skills/learn/behavior.md`) muestra de dónde sale la calidez sin elogios: responder al razonamiento real de la persona y saber qué ya sabe.

### Principios del nuevo comportamiento

Tomados del análisis de vibe-wise, adaptados a notas (inspiración, no copia de texto; si algún pasaje se copia literal, se atribuye en `NOTICE`):

1. **Explicar es explicar.** Si la persona pide entender algo, se explica directo. Una pregunta de vuelta solo cuando la respuesta depende de algo que solo ella sabe.
2. **Preguntar solo cuando la decisión es suya.** Separar «conocimiento que Maca puede dar» de «decisiones que le tocan a la persona» (qué quiere decir, qué camino toma).
3. **Responder a lo que pensó.** Citar o retomar el razonamiento concreto de la nota («dices que X porque Y; Y no alcanza porque…»), no una observación genérica.
4. **Callouts cuando ayudan.** `**Concepto:**` para una idea nueva en una o dos frases; `**Por qué importa:**` para conectar con lo que la persona intenta. Opcionales, nunca de relleno.
5. **Adaptarse al nivel.** Con el perfil de la meta 2, no reexplicar lo dominado y bajar el paso en lo que cuesta.
6. **Diagramas honestos.** Dibujar solo cuando la estructura (flujo, ciclo, jerarquía) es la explicación; si no, texto.
7. **Callarse es válido.** Si no hay nada que aporte, no hacer nada. Sin frase de relleno.

### Una sola acción

Una acción nueva, `think` («Pensar conmigo»), recibe la selección (o la nota entera) y deja que el modelo decida: explicar, cuestionar, dibujar, sugerir un cambio o callarse. Es la misma acción que dispara el router en la meta 3. Las acciones viejas siguen en la API (las usa el futuro cliente de Emacs) pero salen del menú; «Preguntar» y el chat se quedan.

### Prompts como archivos `.md`

Los textos de comportamiento salen del código a `src/core/agent/comportamiento/*.md`, para que Fernando los lea y edite como notas y el diff de un cambio de tono sea legible. Una prueba garantiza que el prompt armado es idéntico antes y después de moverlos (ticket 027), y solo después se cambia el texto (ticket 028).

### Tickets

| # | Ticket | Modelo | Depende de |
| --- | --- | --- | --- |
| 027 | Mover los prompts a archivos `.md` sin cambiar una letra | Haiku | — |
| 028 | Reescribir el comportamiento (base, modos, acciones) y set de evaluación de tono | Opus (redacción y criterio) | 027 |
| 029 | Acción única `think` y menú de selección con una sola acción | Sonnet | 028 |

## Meta 2: carpetas con memoria

Basado en la propuesta [Memoria por proyecto y carpeta para Maca](https://claude.ai/artifact/LzaMmXMsDxGT3k5jdDyKDk).

### Capas

| Capa | Archivo | Escribe | Contenido |
| --- | --- | --- | --- |
| Persona | `.notes-app/persona.md` | Maca (la persona puede editar) | Cómo aprende, nivel por tema, conceptos dominados, dificultades, tono preferido |
| Carpeta | `<carpeta>/AGENTS.md` | La persona (Maca solo propone con un comentario) | Objetivo de la carpeta, público, reglas de estilo, qué no tocar |
| Memoria de carpeta | `<carpeta>/.maca/memoria.md` | Maca | Índice corto: decisiones tomadas, decisión pendiente, qué ya se explicó, correcciones |
| Nota | `nota.md.meta/settings.json` (`instructions`) | La persona | Ya existe |

`.maca/` empieza con punto, así que `normalizeNotePath` ya la excluye de la lista de notas. `AGENTS.md` sí es una nota (termina en `.md` y no está oculta): se ve y se edita como cualquier otra, y la interfaz la marca como «contexto de la carpeta».

### Herencia

Para `ideas/maca/diseno.md` el contexto es, en este orden: persona → `AGENTS.md` raíz → `ideas/AGENTS.md` → `ideas/maca/AGENTS.md` → `ideas/maca/.maca/memoria.md` → instrucciones de la nota. Lo más cercano va al final y gana. Tope total de 16 KB: si se pasa, se recorta desde la raíz y la interfaz lo avisa. La interfaz muestra qué archivos se cargaron en cada turno (defensa contra un `AGENTS.md` ajeno con instrucciones dañinas).

### Consolidación

Tras un turno que terminó bien, un paso aparte (con el mismo modelo o uno más barato, configurable) compara lo que pasó contra la memoria existente y decide por cada hecho: añadir, actualizar, borrar o nada (estilo mem0). Escribe `memoria.md` y `persona.md` en **su propio commit** `maca: memoria`, separado del commit del turno, para verlo en el historial y revertirlo con un clic. No guarda lo que ya está en la nota ni en git. `AGENTS.md` nunca se escribe solo.

### Tickets

| # | Ticket | Modelo | Depende de |
| --- | --- | --- | --- |
| 030 | `context-files.ts`: reunir persona, cadena de `AGENTS.md` y memoria con tope | Haiku | — |
| 031 | Inyectar el contexto heredado en el prompt y evento `context.loaded` | Sonnet | 027, 030 |
| 032 | Formato de `memoria.md` y `persona.md` y operaciones ADD/UPDATE/DELETE puras | Haiku | — |
| 033 | Consolidador tras el turno con commit propio `maca: memoria` | Opus (toca el flujo de commits, núcleo) | 031, 032 |
| 034 | Interfaz: contexto de carpeta, archivos cargados y memoria visible | Sonnet | 031, 033 |

## Meta 3: router de decisiones con Laya

### Qué hace

Cuando el autosave hace un commit de la persona (SPEC §9.4), el servidor arma una entrada corta y le pregunta al router dos cosas:

- `intervenir` (sí/no): ¿hay una decisión o afirmación significativa que valga un comentario?
- `como` (elección): `explicar`, `cuestionar`, `dibujar`, `sugerir`, `callar`.

Entrada del router: el diff del commit (recortado), el índice de persona y la memoria de la carpeta (meta 2), nunca las notas completas. Si `route` es `auto` y `intervenir` es sí, se lanza un turno `think` (meta 1) con `como` como pista. Si Laya se abstiene, la ruta es `review` o el servicio no responde, Maca se calla. El criterio es «hay algo que decir», no tiempo ni número de guardados (lección de vibe-wise).

### Por qué Laya

Local, Apache-2.0, salida tipada con probabilidades calibradas y una abstención honesta (`abstain`, `prediction_set`, `route`), y `fit` aprende de etiquetas propias sin reentrenar el modelo. Para español, `laya-multilingual` o el motor nuevo con lector de 0.8B. Corre en Python, así que va en su propio contenedor (`laya-serve`). Jev (hospedado) queda detrás de la misma interfaz `DecisionRouter`.

### Aprender de Fernando

Cada decisión del router se registra con su resultado: el comentario se aplicó, se respondió, se resolvió sin hacer nada o se borró. Eso produce un CSV en el formato de `laya fit` (`state,intervenir,como`). Laya pide al menos 35 filas para servir una cabeza ajustada y unas cien o más para que `route` sea confiable, así que al principio el router decide en frío y conservador (proactividad apagada por defecto).

### Tickets

| # | Ticket | Modelo | Depende de |
| --- | --- | --- | --- |
| 035 | Spike: verificar API, latencia en CPU, español y licencias de Laya y Jev | Sonnet | — |
| 036 | Servicio `laya` en `docker-compose.yml` (perfil opcional) | Haiku | 035 |
| 037 | `DecisionRouter`: cliente Laya y Jev con Zod, tiempo límite y «callar» por defecto | Sonnet | 035 |
| 038 | Disparo por diff: autosave → router → turno `think`, con enfriamiento | Opus (transversal) | 029, 031, 037 |
| 039 | Registro de decisiones y resultados, exportación para `fit` | Sonnet | 038 |
| 040 | Interfaz: interruptor de proactividad, «Maca está leyendo» y por qué habló o calló | Sonnet | 038 |

## Orden y paralelismo

```
Ola 1 (paralelo):  027 · 030 · 032 · 035
Ola 2:             028 · 031 · 036 · 037
Ola 3:             029 · 033
Ola 4:             034 · 038
Ola 5:             039 · 040
```

027 y 030 no tocan los mismos archivos; 031 y 028 sí tocan `prompts.ts` y van en serie (028 primero o con rebase).

## Supuestos a confirmar

Los tres primeros vienen de las decisiones abiertas de la propuesta de memoria; tomo su recomendación. Los demás son míos.

| # | Supuesto | Alternativa |
| --- | --- | --- |
| S18 | El archivo de carpeta se llama `AGENTS.md` (compatible con Claude Code, Codex y Copilot para Obsidian) | `MACA.md` propio |
| S19 | `persona.md` vive dentro del vault en `.notes-app/`, versionado, con un ajuste para meterlo en `.gitignore` | Fuera del vault, privado |
| S20 | «Proyecto» = cualquier carpeta con `AGENTS.md`; sin concepto extra | Carpetas marcadas a mano |
| S21 | La proactividad (meta 3) viene apagada por defecto y se activa en Ajustes | Encendida |
| S22 | Si el router no responde o duda, Maca se calla | Preguntarle al modelo grande |
| S23 | Laya corre como perfil opcional de Docker Compose (`--profile buddy`), sin GPU | Siempre encendido / GPU |
| S24 | Los botones Explicar, Cuestionar, Profundizar y Dibujar salen del menú; la API los conserva | Quitarlos de la API también |
| S25 | El consolidador de memoria usa el modelo de la nota salvo que Ajustes indique otro | Siempre un modelo barato fijo |
| S26 | Enfriamiento del buddy: como máximo una intervención proactiva cada 10 minutos por nota | Otro valor |

## Riesgos

- **Laya en la nube de Claude Code.** Descargar pesos de Hugging Face puede estar bloqueado por la red; el spike 035 se corre en la máquina de Fernando si hace falta.
- **Licencia del lector.** Laya es Apache-2.0, pero el lector de 0.8B viene de Qwen; el spike revisa su licencia antes de incluirlo en la imagen.
- **Inyección por `AGENTS.md`.** Texto de carpetas importadas tiene poder de instrucción. Se mitiga mostrando qué se cargó y con el tope de tamaño.
- **Memoria que se contradice.** El paso ADD/UPDATE/DELETE y el tope lo contienen; el commit propio permite revertir.
- **Tono sin medición.** Una prueba no mide calidez. El ticket 028 trae un set de casos con rúbrica para revisar a mano con un modelo real antes y después.

## Corrección tras el spike 035 (2026-12-01)

`laya-serve` 0.5.10 solo sirve los encoders; `abstain`, `prediction_set` y `route` existen únicamente en el motor nuevo en proceso, que además cuesta ~1 s y ~5 GB en CPU. Se adopta `laya-multilingual` por `laya-serve` (224 ms, 1.6 GiB). En frío `intervenir` no separa, así que la decisión se toma con `como` y su confianza (tickets 036 y 037 ajustados). El motor nuevo se reevalúa con ≥100 filas etiquetadas. Detalle en `docs/router/laya-spike.md`.

## Adenda 2026-12-02: disparo por párrafo y entrenar antes

Tras integrar 027–040, Maca casi nunca habla: en frío Laya no separa (`intervenir` ≈ 0) y el disparo llega con el commit de autosave, 30 s después de dejar de escribir. Fernando decidió:

- El disparo es **terminar un párrafo** seguido de una pausa corta (ticket 043).
- **Primero se entrena a Laya con ejemplos**: «Pensar conmigo» manual, silencios marcados y un set inicial cuentan como filas (041), y hay un camino probado para `fit` y servir la calibración (044).
- **Opción provisional:** un router con un modelo de lenguaje barato (Haiku con API key u Ollama) que decide mientras Laya aprende y deja cada decisión como ejemplo; Laya puede correr en sombra para comparar (042).

| # | Ticket | Modelo | Depende de |
| --- | --- | --- | --- |
| 041 | Juntar ejemplos: «Pensar conmigo», silencios marcados y set inicial | Sonnet | — |
| 042 | Router provisional con modelo de lenguaje, maestro y modo sombra (opción) | Sonnet | 041 |
| 043 | Disparar al terminar un párrafo | Opus | — |
| 044 | Entrenar a Laya y servir la calibración | Sonnet | 041 |

041 y 043 pueden ir en paralelo (no tocan los mismos archivos salvo `buddy.ts`, que 043 cambia en el disparo y 041 no). 042 y 044 van después de 041.
