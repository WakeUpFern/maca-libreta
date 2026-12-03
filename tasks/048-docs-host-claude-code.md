# 048 — README: correr en el host con Claude Code

**Estado:** integrado (dab38a6)
**Modelo asignado:** haiku (documentación con contenido dado)
**Historial:**
- Intento 1 (haiku, rama `task/048-docs-host-claude-code` @ 65a9055): aprobado. Cinco secciones en orden; comandos probados en un clon limpio. Se integra después del 046, porque describe el motor ya conectado.
**Plan:** `SPEC.md` S1, §12.3 y §12.7

## Objetivo

Que alguien que clona el repo pueda instalar Maca en su máquina y usarla con su Claude Code, o con otro motor, sin leer SPEC.md.

## Contexto

- `README.md`, `.env.example`
- `SPEC.md` S1, S27, §12.3, §12.4, §12.7.1

## Interfaz exacta

El README queda con estas secciones, en este orden:

1. **Requisitos:** Node y pnpm (versiones de `package.json`), git, y uno de: Claude Code, Ollama o una API compatible con OpenAI.
2. **Instalar y correr en tu máquina:** `pnpm install`, `pnpm build`, `pnpm start`, `MACA_VAULT_DIR`. Es la forma principal.
3. **Motor Claude Code:** instala Claude Code y corre `claude` una vez para iniciar sesión. Maca usa esa sesión y nunca ve tus credenciales. Alternativa: `ANTHROPIC_API_KEY` en el entorno. Párrafo de términos: con tu sesión es uso personal en tu máquina; si vas a usar Maca de otra forma, usa una API key (enlace a `https://code.claude.com/docs/en/legal-and-compliance`).
4. **Otros motores:** Ollama y compatibles con OpenAI (lo que ya existe).
5. **Docker (opcional):** solo para Ollama o proveedores HTTP; dentro de Docker el motor Claude Code no está disponible.

- `.env.example` documenta `ANTHROPIC_API_KEY` como opcional para el motor Claude Code.

## Criterios de aceptación

- Las cinco secciones existen con ese contenido. Los comandos del README corren tal cual en un clon limpio (el worker lo prueba y pega la salida en el reporte).
- `pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Cambios de código.
