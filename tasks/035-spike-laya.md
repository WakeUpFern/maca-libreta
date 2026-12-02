# 035 — Spike: Laya y Jev como router

**Estado:** integrado (b3bbb7f)
**Modelo asignado:** sonnet (investigación con decisiones; sin código de producto)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, supuesto S23

## Objetivo

Confirmar con pruebas reales cómo se sirve Laya, qué API expone, cuánto tarda en CPU con texto en español y bajo qué licencias vienen los pesos, para fijar la interfaz de los tickets 036 y 037.

## Contexto

- github.com/NandhaKishorM/laya (README, docs de Docker y `laya-serve`, `LOCAL_SETUP.md`, `BENCHMARKS.md`)
- Jev (alternativa hospedada; revisar su documentación pública)
- `docs/plan-buddy.md`

Puede requerir la máquina de Fernando: la sesión en la nube quizá no descargue pesos de Hugging Face. Si es así, el worker deja los comandos listos en el reporte.

## Entregable

`docs/router/laya-spike.md` con:

1. Versión de `laya` probada y cómo se instala en un contenedor `python:3.12-slim` (CPU).
2. `laya-serve`: puerto, rutas, autenticación (`LAYA_API_KEY`), y si existe una ruta compatible con Jev (`/v1/systemone` u otra). Un ejemplo `curl` de petición y respuesta reales.
3. Pregunta de prueba del buddy, con 10 diffs de ejemplo en español (5 donde Maca debería hablar, 5 donde no):
   ```json
   { "intervenir": { "type": "noul", "instructions": "¿El cambio contiene una decisión o afirmación significativa que valga un comentario de un compañero de estudio?" },
     "como": { "type": "choice", "instructions": "Si interviene, ¿qué ayudaría más?", "criteria": { "explicar": "...", "cuestionar": "...", "dibujar": "...", "sugerir": "...", "callar": "..." } } }
   ```
   Para cada modelo (`laya-multilingual`, motor nuevo con lector 0.8B): respuestas, `route`, `abstain`, latencia p50 y p95 en CPU, memoria RAM y tamaño de imagen.
4. Licencias: laya (Apache-2.0), pesos de cada checkpoint y del lector (Qwen u otro). ¿Se pueden incluir en una imagen MIT?
5. Jev: endpoint, formato, precio o límites, y si la misma pregunta se puede mandar sin cambiar el esquema.
6. Recomendación: modelo por defecto, si el motor nuevo vale su costo en CPU, y el esquema exacto de petición y respuesta que el 037 debe validar con Zod.

## Criterios de aceptación

- El documento tiene números medidos, no copiados del README, o dice claramente cuáles no pudo medir y por qué.
- Ningún cambio fuera de `docs/router/`.

## Fuera de alcance

- Código de producto, Docker Compose (036), cliente TS (037).
