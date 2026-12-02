# Spike 035: Laya (y Jev) como router de decisiones

**Fecha:** 2026-12-01 · **Máquina:** la de Fernando (20 hilos, 30 GB RAM, Docker, sin GPU; la descarga de pesos de Hugging Face funcionó) · **Ticket:** `tasks/035-spike-laya.md`

Todo número de este documento fue medido salvo donde dice «no medido». Los scripts y datos están en esta carpeta:

- `laya-spike-diffs.json`: los 10 diffs (5 donde Maca debería hablar, 5 donde no).
- `laya-spike-questions.json`: la pregunta de prueba del buddy.
- `laya-spike-bench-serve.py`: mide `laya-serve` por HTTP (solo biblioteca estándar).
- `laya-spike-bench-agent.py`: mide el motor nuevo en proceso (`laya.Agent`).

## Resumen

1. `laya-serve` funciona en `python:3.12-slim` sobre CPU y habla el protocolo de Jev (`POST /v1/systemone`).
2. **`laya-serve` 0.5.10 no sirve el motor nuevo (lector 0.8B).** Sirve los tres checkpoints encoder (`english`, `multilingual`, `typed-decisions`). El motor nuevo solo se usa con `laya.Agent(vegaml=True)` en proceso, así que necesitaría un punto de entrada propio.
3. **En frío (sin `fit`), ningún modelo resuelve la pregunta del buddy.** `multilingual` da `intervenir` casi 0 en todo; el motor nuevo siempre elige `dibujar` y se abstiene en `como`. Con proactividad apagada por defecto y «callar» ante la duda (S21, S22) esto es seguro, pero inútil hasta que haya etiquetas.
4. Licencias: todo Apache-2.0 o MIT. Se puede redistribuir en una imagen MIT, pero conviene descargar los pesos al primer arranque en lugar de hornearlos.

## 1. Versión e instalación

Probado: `laya 0.5.10`, `vegaml 0.20.5`, `torch 2.15.0+cpu`, `transformers 5.25.0`, `fastapi 0.165.0`, `uvicorn 0.55.0`, Python 3.12.

```dockerfile
FROM python:3.12-slim
ENV PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 TORCH_DISABLE_NATIVE_JIT=1 HF_HOME=/hf
RUN pip install torch --index-url https://download.pytorch.org/whl/cpu
RUN pip install "laya[serve]"
```

- Imagen resultante, sin pesos: **1.82 GB**.
- `TORCH_DISABLE_NATIVE_JIT=1` es el que usa el Dockerfile oficial de laya (sin compilador de C, PyTorch intenta compilar kernels Triton y falla en cada petición).
- Los pesos se descargan solos en la primera petición hacia `HF_HOME`. Hay que montar un volumen ahí. Descargas medidas:

| Pieza | Tamaño en disco |
| --- | --- |
| `laya-multilingual` (en el repo `convaiinnovations/laya`, subcarpeta `multilingual`) | 647 MB |
| Lector `Qwen/Qwen3.5-0.8B` | 1.7 GB |
| Motor `nandakishorm/vega-U` (`engine.safetensors` + `port.safetensors`) | 63 MB |

- El repo oficial trae su propio `Dockerfile` y `compose.http.yaml` (python 3.11, usuario 10001, healthcheck, publica en `127.0.0.1`). El 036 puede partir de ellos en vez de la receta de arriba.

## 2. `laya-serve`

```bash
docker run -d -p 127.0.0.1:8765:8000 -v laya-spike-hf:/hf \
  -e LAYA_API_KEY=spike-key -e LAYA_PRELOAD=0 -e LAYA_THREADS=8 laya-spike laya-serve
```

| Aspecto | Valor |
| --- | --- |
| Puerto | `LAYA_PORT`, por defecto 8000 (en el contenedor se enlaza a `0.0.0.0`; publicar solo a `127.0.0.1`) |
| Rutas | `GET /health`, `POST /v1/systemone`, `POST /v1/systemone/batch`, `POST /v1/route` |
| Autenticación | `LAYA_API_KEY` activa `Authorization: Bearer <key>` en todas las rutas salvo `/health`. Medido: sin cabecera, `401`. `/health` responde `{"status":"ok"}` sin detalle |
| Jev | `POST /v1/systemone` **es** el protocolo de Jev. `model: "jev-1"` u otro id desconocido significa «que elija el router». `LAYA_JEV_STRICT=1` recorta la respuesta al contrato estricto de Jev |
| Límites | cuerpo 2 MiB, `state` 50 000 caracteres, 64 preguntas, 16 peticiones concurrentes (`503` si hay más), un solo hilo de inferencia |
| Carga | `LAYA_PRELOAD=0` carga el checkpoint en la primera petición. La primera petición medida tardó **14.4 s** con descarga incluida |

Petición y respuesta reales (curl contra el contenedor, modelo `multilingual`, respuesta tal cual):

```bash
curl -s localhost:8765/v1/systemone -H 'authorization: Bearer spike-key' -H 'content-type: application/json' -d '{
  "state": "@@ Historia.md\n+Decidí que la causa principal de la Revolución francesa fue el precio del pan.",
  "questions": {"intervenir": {"type": "noul",
    "instructions": "¿El cambio contiene una decisión o afirmación significativa que valga un comentario de un compañero de estudio?"}}}'
```

```json
{"model":"laya-rl-agent","answers":{"intervenir":{"type":"noul","noul":0.1555,"confidence":0.8445,"answer_confidence":0.8445,"action":{"act_probability":1.0}}},"usage":{"input_tokens":70,"output_tokens":0,"state_tokens":23,"state_tokens_dropped":0,"truncated":false,"truncated_questions":[]},"routing":{"model":"multilingual","repo":"convaiinnovations/laya/multilingual","reason":"Latin script but language looks like 'es', not English","detection":{"script":"latin","script_profile":{"latin":1.0},"language":"es","is_english":false,"language_undecided":false,"diacritic_rate":0.0213,"non_latin_fraction":0.0,"mixed_segment":null},"workflow":null}}
```

Hallazgos importantes para el 037:

- **Los checkpoints encoder servidos por HTTP no devuelven `abstain`, `prediction_set` ni `route`.** Solo `noul`/`choice`, `probabilities`, `confidence`, `answer_confidence`. Esos campos solo aparecen con el motor nuevo en proceso. El cliente debe tratarlos como opcionales.
- Un `noul` es la probabilidad de «sí» (`noul: 0.1555`). Un `choice` trae `choice` y `probabilities` por opción.
- `min_confidence` (opcional en la petición) añade `abstention` (`passed`/`abstained`/`unevaluated`), `abstention_threshold` y `low_confidence` por respuesta. Alternativa de abstención disponible también con el encoder.
- Los textos con `state` en español se enrutan solos a `multilingual` (`routing.model`).

## 3. Pregunta de prueba del buddy

Los diffs y la pregunta están en `laya-spike-diffs.json` y `laya-spike-questions.json`. En `como` los criterios son frases descriptivas de cada opción; la pregunta usa `noul` e `choice` con el esquema del ticket. Cada diff se midió 5 veces (50 peticiones por modelo, después de una de calentamiento), una petición a la vez.

### 3.1 `laya-multilingual` por `laya-serve` (8 hilos)

Latencia por petición de dos preguntas: **p50 224 ms, p95 252 ms**. RAM del contenedor tras la prueba: **1.6 GiB**. Imagen 1.82 GB más 647 MB de pesos.

| Diff | Debía hablar | `intervenir` (noul) | `como` | `answer_confidence` de `como` |
| --- | --- | --- | --- | --- |
| h1 entropía | sí | 0.001 | explicar | 0.48 |
| h2 pan y Revolución | sí | 0.019 | explicar | 0.64 |
| h3 git en vez de BD | sí | 0.005 | sugerir | 0.60 |
| h4 p-valor | sí | 0.005 | explicar | 0.31 |
| h5 mitocondria | sí | 0.001 | cuestionar | 0.51 |
| n1 lista de compras | no | 0.001 | callar | 0.49 |
| n2 diario | no | 0.012 | callar | 0.83 |
| n3 acento | no | 0.000 | callar | 0.34 |
| n4 reunión | no | 0.007 | cuestionar | 0.37 |
| n5 punto y saltos | no | 0.000 | cuestionar | 0.52 |

- `abstain` y `route`: no existen en este modo (ver sección 2).
- `intervenir` no sirve con un umbral: los cinco casos de hablar y los de callar quedan entre 0 y 0.02. Separan mal (AUC aproximado 0.64, calculado sobre estos 10 puntos).
- `como` tiene señal: callar en 3 de 5 casos de no hablar, y nunca callar en los de hablar. Podría gobernar la decisión (`como != callar`) mejor que `intervenir`. Con 10 muestras es indicativo, no una medida de exactitud.

### 3.2 Motor nuevo (`laya.Agent(vegaml=True)`, lector Qwen3.5-0.8B) en proceso

| Hilos de torch | Carga | Latencia p50 | p95 | RSS máximo |
| --- | --- | --- | --- | --- |
| 1 | 3.2 s (con caché) | 3243 ms | 4250 ms | 4.98 GB |
| 4 | 2.9 s | **1011 ms** | **1138 ms** | 4.98 GB |
| 8 (valor por defecto del script) | 25.8 s (primera carga, con descarga) | 1190 ms | 1407 ms | 5.04 GB |

- Mejor valor medido: **4 hilos, ~1.0 s por petición de dos preguntas**, unas 4.5 veces más lento que `multilingual`. El README recomienda un hilo, pero aquí un hilo fue 3 veces más lento: hay que medir en el equipo de destino.
- Imagen 1.82 GB más 1.7 GB del lector más 63 MB del motor, y 5 GB de RAM.

| Diff | Debía hablar | `intervenir` (noul) | `como` | `abstain` / `route` de `como` |
| --- | --- | --- | --- | --- |
| h1 | sí | 0.139 | dibujar | true / review |
| h2 | sí | 0.100 | dibujar | true / review |
| h3 | sí | 0.083 | dibujar | true / review |
| h4 | sí | 0.078 | dibujar | true / review |
| h5 | sí | 0.060 | dibujar | true / review |
| n1 | no | 0.018 | dibujar | true / review |
| n2 | no | 0.042 | dibujar | true / review |
| n3 | no | 0.034 | dibujar | true / review |
| n4 | no | 0.199 | dibujar | true / review |
| n5 | no | 0.060 | dibujar | true / review |

- `intervenir`: `abstain` false y `route` auto en las 10, con `noul` entre 0.02 y 0.20. Ordena mejor que el encoder (AUC aproximado 0.78) pero con una probabilidad absoluta baja, y el falso positivo más alto es una reunión (n4, 0.199).
- `como`: siempre `dibujar`, siempre con `abstain: true` y `route: review`. Con S22 (si duda, callar) Maca nunca intervendría.
- Forma exacta de una respuesta `noul` del motor nuevo: `{"type":"noul","probabilities":{"false":0.861257,"true":0.138743},"answer_confidence":0.861257,"confidence":0.4191,"prediction_set":["false"],"abstain":false,"unbound":false,"readout":"engine","noul":0.138743,"settle_steps":12,"energy":-1.2148438692092896,"route":"auto","route_reason":"conformal singleton, not abstaining"}`.

### 3.3 Qué no se midió

- **Exactitud en un conjunto real.** Diez diffs bastan para ver que el modo en frío falla, no para fijar umbrales.
- **`laya fit`.** Pide al menos 35 filas etiquetadas (`VegaAgent.min_rows`, según el README) y no hay etiquetas todavía. Es la vía para que el router sirva de algo (plan, «Aprender de Fernando»).
- Los lectores `4b` y `gemma-1b` (este último es un modelo restringido, pide `HF_TOKEN` y aceptar su licencia, así que quedó descartado de entrada).
- Los checkpoints `english` y `typed-decisions` (el texto es español).
- Entradas largas: los diffs de prueba miden menos de 60 tokens. Un diff real recortado tardará más.

## 4. Licencias

| Pieza | Licencia | Fuente |
| --- | --- | --- |
| `laya` (paquete) | Apache-2.0 | `pyproject.toml` del repo, tarjeta de Hugging Face |
| `convaiinnovations/laya-multilingual` (pesos) | Apache-2.0 | tarjeta del modelo |
| Base de `laya-multilingual`: `jhu-clsp/mmBERT-base` | MIT | tarjeta del modelo |
| `vegaml` y `nandakishorm/vega-U` (pesos del motor) | Apache-2.0 | tarjeta del modelo |
| Lector `Qwen/Qwen3.5-0.8B` | Apache-2.0 | tarjeta del modelo |
| Lector `gemma-3-1b-it` | licencia Gemma, restringida | tarjeta de vega-U |

- **¿Se pueden incluir en una imagen MIT?** Sí. Apache-2.0 y MIT permiten redistribuir. Lo que exigen es conservar las licencias y avisos (`LICENSE` y `NOTICE` de laya, vegaml y Qwen, y el aviso MIT de mmBERT) dentro de la imagen o del repo. Las dependencias de Python (torch, transformers) no se revisaron una por una en este spike.
- Recomendación práctica: **no hornear los pesos**; descargarlos al primer arranque en un volumen. La imagen queda pequeña, el repo no redistribuye 2 GB de pesos y las licencias siguen aplicando a quien descarga.
- La tarjeta de laya anuncia un producto comercial aparte (Embedding Space, «aprendizaje continuo»). No es parte del paquete y no se usa aquí.
- No medido: la lista completa de licencias transitivas de la imagen (`pip-licenses`). Hacerlo antes de publicar una imagen.

## 5. Jev

Jev no se pudo probar: no hay clave y, según una fuente secundaria, TypeSafe tiene pausado el registro de cuentas nuevas. Esta sección viene de documentación pública y de fuentes secundarias (no de TypeSafe directamente), así que puede estar desactualizada.

| Aspecto | Dato | Confianza |
| --- | --- | --- |
| Endpoint | `POST https://api.typesafe.ai/v1/systemone` con `Authorization: Bearer <key>` | fuentes secundarias (Apidog, LiteLLM) |
| Modelo | `jev-latest` (resolvía a `jev-1.13.0`); el README de laya compara contra «Jev 1.14» | fuentes secundarias |
| Formato | El mismo que sirve `laya-serve`: `state` + `questions` (`choice`, `score`, `noul`). `laya-serve` se diseñó para ser compatible con clientes de Jev | `docs/http-api.md` de laya |
| Entrada | Solo texto | Zuplo (fuente secundaria) |
| Precio | 0.042 USD por millón de tokens de entrada, salida gratis | flaviocopes.com, actualizado 2026-10-09; reventas cobran más |
| Límites | 80 peticiones/s y 100 000 tokens/s, `429` al pasarlos; en acceso anticipado | flaviocopes.com |
| Cuentas | Sin plan gratuito propio; registro nuevo pausado | flaviocopes.com |

- **¿Se manda la misma pregunta sin cambiar el esquema?** Sí en teoría: el cuerpo de la petición es idéntico, solo cambia la URL base y la clave. No se comprobó contra Jev real.
- Lo que Jev **no** devuelve: `abstain`, `prediction_set`, `route`, `unbound` (son de laya). Su respuesta trae `confidence` por pregunta (en `noul` no hay `confidence`, según `docs/http-api.md`). Con Jev, `route` no existe, así que el 037 debe decidir con `answer_confidence`/`noul` y umbral propio, o con `min_confidence` si el servidor lo acepta (no verificado en Jev).
- Costo estimado de un diff de ~100 tokens con ~150 de preguntas: unos 250 tokens por petición, del orden de 0.00001 USD. El costo no es el problema; sí lo es que la cuenta nueva no se pueda abrir.

## 6. Recomendación

**Modelo por defecto: `laya-multilingual` por `laya-serve`.**

- 224 ms p50, 1.6 GiB de RAM, 647 MB de pesos, servidor listo para usar con autenticación y Docker.
- Con 10 diffs el motor nuevo ordena mejor `intervenir` (0.78 contra 0.64 de AUC aproximado) pero cuesta ~4.5 veces más tiempo, ~3 veces más RAM, 2.5 veces más descarga, y `laya-serve` no lo sirve (habría que escribir y mantener un servidor propio). Con diez muestras esa diferencia no justifica ese costo.
- **No vale su costo en CPU todavía.** Reevaluarlo cuando haya ≥100 filas etiquetadas del propio Fernando: es la condición para que `fit` y `route` (solo del motor nuevo) tengan sentido. Si entonces se adopta, el 036 necesita un punto de entrada propio y no `laya-serve`.

**Decisión del router con el encoder.** Como `intervenir` no separa, el 037 no debe usar un umbral sobre `noul`. Usar `como`: intervenir solo si `como.choice != "callar"` **y** `como.answer_confidence >= umbral` (el umbral por defecto del 037 debe ser alto, por ejemplo 0.6, y configurable). `intervenir` queda como segunda señal opcional. En los 10 diffs de prueba esa regla da, con umbral 0.6: h2 sí (explicar 0.64), h3 sí (sugerir 0.60), los otros tres de hablar quedan en silencio, y los cinco de callar quedan en silencio. Sirve como punto de partida conservador; no debe presentarse como calibrada.

**Esquema para el 037 (Zod).** Es el mismo para laya-serve y Jev; lo que difiere son los campos opcionales.

Petición (`POST {baseUrl}/v1/systemone`, cabecera `Authorization: Bearer <key>` solo si hay clave):

```ts
const Criteria = z.record(z.string());
const Question = z.discriminatedUnion("type", [
  z.object({ type: z.literal("noul"), instructions: z.string() }),
  z.object({ type: z.literal("choice"), instructions: z.string(), criteria: Criteria }),
]);
const RouterRequest = z.object({
  state: z.string().max(50_000),
  questions: z.record(Question),
  model: z.string().optional(),
  min_confidence: z.number().min(0).max(1).optional(),
});
```

Respuesta (todo lo que no es obligatorio es opcional, porque cambia entre encoder, motor nuevo y Jev):

```ts
const Probs = z.record(z.number());
const NoulAnswer = z.object({
  type: z.literal("noul"),
  noul: z.number().min(0).max(1),
  answer_confidence: z.number().optional(),
  confidence: z.number().optional(),
  abstain: z.boolean().optional(),
  route: z.enum(["auto", "review"]).optional(),
  prediction_set: z.array(z.string()).optional(),
});
const ChoiceAnswer = z.object({
  type: z.literal("choice"),
  choice: z.string(),
  probabilities: Probs,
  answer_confidence: z.number().optional(),
  confidence: z.number().optional(),
  abstain: z.boolean().optional(),
  route: z.enum(["auto", "review"]).optional(),
  prediction_set: z.array(z.string()).optional(),
});
const RouterResponse = z.object({
  answers: z.object({ intervenir: NoulAnswer, como: ChoiceAnswer }),
  usage: z.object({ input_tokens: z.number() }).passthrough().optional(),
}).passthrough();
```

Reglas para el cliente:

1. Tiempo límite corto (por ejemplo 3 s para el encoder; el motor nuevo necesitaría más) y **callar** ante cualquier error, `401`, `429`, `503`, tiempo agotado o respuesta que no pase el esquema.
2. Si hay `abstain: true` o `route: "review"`, callar. Si no hay esos campos, aplicar la regla de `como` de arriba.
3. Validar que `como.choice` sea una de las cinco claves enviadas; si no, callar.
4. No mandar notas completas: solo el diff recortado (límite de 50 000 caracteres del servidor, y mejor mucho menos por latencia) más el índice de persona y la memoria de carpeta del plan.
5. `LAYA_API_KEY` y la clave de Jev nunca van al repo de notas ni a logs.

**Para el 036 (Compose, perfil `buddy`):** servicio `laya` con `laya-serve`; `LAYA_API_KEY` por secreto, `LAYA_BIND_ADDRESS=127.0.0.1`, `LAYA_MODELS=multilingual`, `LAYA_PRELOAD=1`, `LAYA_THREADS` igual a los núcleos físicos, `LAYA_DEFAULT_MODEL=multilingual`, volumen para `HF_HOME`, healthcheck sobre `/health`. Primer arranque: ~650 MB de descarga y ~15 s.

## Hallazgos que afectan al plan

- S22 («si el router duda, callar») se cumple solo, pero también implica que **en frío el router casi nunca interviene** con el motor nuevo. Para el encoder, la regla de `como` sí interviene en algunos casos.
- El plan dice que la «abstención honesta» y `route` de Laya sustentan la meta 3. Con el encoder servido por HTTP **esos campos no existen**; solo el motor nuevo en proceso los trae. Conviene ajustar el texto del plan y la sección «Por qué Laya» del 037.
- El plan llama a «el motor nuevo con lector de 0.8B» una opción de `laya-serve`; en 0.5.10 no lo es.

## Comandos para reproducir

```bash
docker build -t laya-spike <carpeta con el Dockerfile de la sección 1>
docker volume create laya-spike-hf
docker run -d --name laya-spike -p 127.0.0.1:8765:8000 -v laya-spike-hf:/hf \
  -e LAYA_API_KEY=spike-key -e LAYA_PRELOAD=0 -e LAYA_THREADS=8 laya-spike laya-serve
python3 docs/router/laya-spike-bench-serve.py http://127.0.0.1:8765 spike-key multilingual 5

docker run --rm -v laya-spike-hf:/hf -v "$PWD/docs/router:/spike:ro" laya-spike \
  python /spike/laya-spike-bench-agent.py 5 True 4
```
