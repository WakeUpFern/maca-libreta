# 017 — Docker

**Estado:** pendiente
**Modelo asignado:** haiku
**Historial:** —

## Objetivo

Correr Maca Libreta con `docker compose up` sobre un vault montado (`SPEC.md` S1, S2, §12.1, §13).

## Contexto

- `CLAUDE.md`
- `SPEC.md` S1, S2, §12.1 (Ollama en Docker), §13
- `package.json`, `next.config.*`

## Interfaz exacta

- `Dockerfile` multi-etapa con Node 22 y pnpm, `output: "standalone"` de Next, `git` instalado en la imagen final, usuario no root, `MACA_VAULT_DIR=/vault`, `HOSTNAME=0.0.0.0`.
- `docker-compose.yml`: servicio `maca`, `ports: ["127.0.0.1:3000:3000"]`, volumen `${MACA_VAULT:-./vault}:/vault`, `env_file: .env`, `extra_hosts: ["host.docker.internal:host-gateway"]`.
- `.env.example` con nombres de variables y sin valores reales; `.dockerignore` que excluye `.env`, `node_modules`, `.next`, `.git`.
- `README.md` en español: qué es, cómo arrancar con Docker, cómo configurar un proveedor compatible con OpenAI y Ollama, licencia MIT.

## Criterios de aceptación

- `docker build .` termina sin errores.
- `docker compose up` con un vault vacío arranca y `GET http://127.0.0.1:3000/api/notes` responde 200 con `{"notes":[]}` y el vault queda como repo git.
- Ningún secreto en la imagen (`docker history` y el contenido de `/app` sin `.env`).

## Fuera de alcance

- CI y despliegue en la nube.
