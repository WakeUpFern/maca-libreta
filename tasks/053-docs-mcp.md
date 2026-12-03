# 053 — README: conectar Claude al MCP de Maca

**Estado:** integrado (40b5748)
**Modelo asignado:** haiku (documentación con contenido dado)
**Historial:** intento 1 con worker-haiku (2026-12-03): aprobado, rama task/053-docs-mcp (03fae6e).
**Plan:** `SPEC.md` §17

## Objetivo

Que alguien con Maca corriendo pueda conectar Claude Code o Claude Desktop a su libreta en dos minutos.

## Contexto

- `README.md`, `.env.example`, `package.json`
- `SPEC.md` §13, §17.1 y §17.5

## Interfaz exacta

El README suma una sección «Usar tu libreta desde Claude», después de «Otros motores», con:

1. Qué hace: Claude, desde cualquier carpeta, puede leer, buscar, comentar y crear notas. Solo edita notas en modo escribir. Cada cambio es un commit con autor `claude-externo` que se revierte desde el historial.
2. Requisito: Maca corriendo (`pnpm start`).
3. Claude Code:

   ```bash
   claude mcp add --scope user maca-libreta -- pnpm --dir /ruta/a/maca-libreta mcp
   ```

4. Claude Desktop: el bloque JSON de `mcpServers` con `command: "pnpm"`, `args: ["--dir", "/ruta/a/maca-libreta", "mcp"]` y `env` con `MACA_URL` y `MACA_AGENT_NAME` opcionales.
5. Variables: `MACA_URL` (default `http://127.0.0.1:3000`) y `MACA_AGENT_NAME` (default `claude-externo`).
6. Seguridad: el MCP solo habla con Maca en tu máquina, y una página web no puede usar esa API (S31).

7. Subsección «Desde otro dispositivo (Tailscale)», tal cual SPEC §13 (S32): en la máquina de Maca `tailscale serve --bg 3000`; la app se abre en `https://<máquina>.<tailnet>.ts.net`; en la otra máquina se clona el repo, `pnpm install` y se registra el MCP con `MACA_URL` apuntando a esa URL (ejemplo con `claude mcp add --scope user -e MACA_URL=https://… maca-libreta -- pnpm --dir /ruta mcp`). Advertencia en negritas: nunca `tailscale funnel` ni exponer el puerto, porque Maca no tiene autenticación; todo dispositivo de tu tailnet puede usarla.

- `package.json`: `"dev": "next dev -H 127.0.0.1"` y `"start": "next start -H 127.0.0.1"` (§13: hoy `next start` escucha en todas las interfaces). El Dockerfile no se toca (usa `HOSTNAME=0.0.0.0` dentro del contenedor). En la sección 2 del README, cambia `http://localhost:3000` por `http://127.0.0.1:3000`.
- `.env.example` documenta `MACA_URL` y `MACA_AGENT_NAME` como variables del proceso MCP, no del servidor.

## Criterios de aceptación

- La sección existe con ese contenido. El worker corre el comando de `claude mcp add` en una carpeta temporal con `--scope local` y luego `claude mcp remove`, y pega la salida en el reporte. Si `claude` no está disponible, lo dice.
- Con `pnpm build` y `pnpm start`, `ss -ltnp | grep 3000` muestra `127.0.0.1:3000` y no `*:3000` ni `0.0.0.0:3000`. Pega la salida en el reporte.
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Otros cambios de código fuera de los dos scripts de `package.json`.
