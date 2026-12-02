# 044 — Entrenar a Laya con los ejemplos y servir el resultado

**Estado:** pendiente
**Modelo asignado:** sonnet (Python en el contenedor, decisiones según lo que exista en `laya`)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, adenda 2026-12-02

## Objetivo

Tener un camino probado de punta a punta: exportar los ejemplos (041), correr `fit`, y que el router de Maca use el modelo ajustado, midiendo si mejora frente al modo en frío.

## Contexto

- `docs/router/laya-spike.md` (ojo: `laya-serve` 0.5.10 solo sirve los encoders y `fit` está documentado para el motor nuevo en proceso), `docs/router/afinar.md` (los comandos de `fit` no se probaron)
- `docker/laya/`, `docker-compose.yml`, `src/core/router/http.ts`
- `docs/router/set-inicial.csv` y `GET /api/router/dataset` (041)

Puede requerir la máquina de Fernando (descarga de pesos).

## Interfaz exacta

1. **Verificar primero.** Con la versión fijada de `laya`, comprobar y documentar en `docs/router/afinar.md`:
   - si `fit`/`calibrate` funciona con `laya-multilingual` (encoder) o solo con el motor nuevo;
   - si `laya-serve` puede cargar una calibración guardada (`load_calibration`) y cómo.
2. **Según el resultado:**
   - si `laya-serve` carga la calibración: script `docker/laya/fit.py` que lee el CSV, corre `fit`, guarda en `/hf/calibracion-router` y deja que el servicio la cargue al arrancar (variable `LAYA_CALIBRATION_DIR`);
   - si no: un servidor mínimo propio `docker/laya/serve.py` (FastAPI, mismo contrato `POST /v1/systemone` y `GET /health`, misma `LAYA_API_KEY`) que carga `laya.Agent` con la calibración, para que el cliente TypeScript no cambie. Documentar RAM y latencia.
3. **Medir.** `docker/laya/evaluar.py`: separa 20 % del CSV, compara en frío contra ajustado (exactitud de `intervenir` y de `como`, cuántos `route: auto`) e imprime una tabla que se copia a `docs/router/afinar.md`.
4. Si el ajuste no supera al modo en frío en lo separado, el reporte lo dice y se recomienda seguir con el router provisional (042).

## Criterios de aceptación

- `docs/router/afinar.md` con comandos probados (no «revisa la ayuda») y la tabla de evaluación con números medidos.
- Con la calibración cargada, `curl` a `/v1/systemone` con un caso del set devuelve una respuesta que el `RouterResponse` de `http.ts` acepta (prueba con un ejemplo real guardado como fixture).
- `docker compose --profile buddy config` válido.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Reentrenar el lector o el encoder (fine-tuning con gradiente). `fit` solo ajusta una cabeza pequeña.
- Ajustar automáticamente sin que la persona lo pida.
