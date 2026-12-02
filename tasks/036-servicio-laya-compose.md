# 036 — Servicio `laya` en Docker Compose

**Estado:** integrado (aef1fda)
**Modelo asignado:** haiku (configuración con la interfaz fijada por el spike)
**Historial:** —
**Plan:** `docs/plan-buddy.md`, meta 3, supuesto S23

## Objetivo

Levantar Laya como un contenedor aparte, opcional, solo visible para el servidor de Maca.

## Contexto

- `docs/router/laya-spike.md` (035): versión, modelo, puerto y rutas
- `docker-compose.yml`, `Dockerfile`, `.env.example`, `README.md`

## Interfaz exacta

1. `docker/laya/Dockerfile`: `python:3.12-slim`, instala la versión fijada de `laya` con el extra de servidor, usuario sin privilegios, `laya-serve` escuchando en `0.0.0.0:<puerto del spike>` dentro de la red de Compose.
2. `docker-compose.yml`: servicio `laya` con `profiles: ["buddy"]`, sin `ports` publicados, volumen `laya-cache` para los pesos de Hugging Face, `LAYA_API_KEY` desde `.env`, `healthcheck` contra la ruta de salud y `restart: unless-stopped`. El servicio `maca` recibe `MACA_ROUTER_URL=http://laya:<puerto>` y `MACA_ROUTER_KEY` solo cuando el perfil está activo (o documentar la variable para ponerla a mano).
3. `.env.example`: `LAYA_API_KEY`, `MACA_ROUTER`, `MACA_ROUTER_URL`, `MACA_ROUTER_KEY`, con comentarios en español.
4. `README.md`: sección «Maca proactiva (opcional)» con `docker compose --profile buddy up -d`, tamaño de descarga y RAM esperada.

**Valores fijados por el spike (`docs/router/laya-spike.md` §1 y §6):** `laya==0.5.10`, puerto 8000, ruta de salud `/health`, `LAYA_MODELS=multilingual`, `LAYA_DEFAULT_MODEL=multilingual`, `LAYA_PRELOAD=1`, `LAYA_THREADS` = núcleos físicos, `HF_HOME` en el volumen `laya-cache`. Primer arranque: ~650 MB de descarga, ~1.6 GiB de RAM. Los pesos se descargan al primer arranque, no se hornean en la imagen. `laya-serve` no sirve el motor nuevo (0.8B): no se incluye.

## Criterios de aceptación

- `docker compose config` y `docker compose --profile buddy config` válidos.
- Sin perfil, `docker compose up` no construye ni arranca `laya`.
- El puerto de Laya no se publica al host.
- Prueba manual en `docs/pruebas-manuales.md`: levantar el perfil, `curl` desde el contenedor `maca` a la ruta de salud.

## Fuera de alcance

- Código TypeScript (037).
