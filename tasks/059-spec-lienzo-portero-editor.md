# 059 — SPEC: lienzo HTML, Haiku como portero y editor visual

**Estado:** integrado (0939a87)
**Modelo asignado:** haiku (solo texto; las interfaces ya están fijadas en 060–062)
**Historial:** haiku, intento 1: PASS. El líder fijó `NoteView.drawings[].content` (antes `svg`).

## Objetivo

Que SPEC.md, CLAUDE.md y README describan las decisiones de 060, 061 y 062 antes del código.

## Contexto

- `tasks/060-portero-haiku.md`, `tasks/061-lienzo-html.md`, `tasks/062-editor-visual.md`: copia sus interfaces, no las inventes ni las cambies.
- `SPEC.md` §1 (supuestos), §4 (esquemas), §7 (herramientas), §8 (prompts; guía de dibujo), §9.4 (buddy), §16 (router), la sección de la interfaz y la de seguridad; `CLAUDE.md` (Reglas de código); `README.md`.

## Cambios

- Supuestos nuevos con fecha 2026-12-04: S33 lienzo HTML/markdown sin reglas de dibujo, dentro del sandbox; S34 Haiku es el portero por defecto, decide si interviene y con qué modelo (Sonnet por defecto; Opus solo con `router.maxModel: "opus"`, que la persona activa en Ajustes con advertencia, y solo si la tarea lo amerita), y sus decisiones son el dataset de Laya; S35 editor visual con markdown enriquecido (sintaxis exacta de 062). Si alguno reemplaza a un supuesto anterior, dilo en ese supuesto sin borrarlo.
- §4: `Drawing.format`, `RouterConfig.kind` con `"haiku"` por defecto, `RouterConfig.maxModel` (default `"sonnet"`), `RouterDecision.model`. En la interfaz, el control de tope de modelo con su advertencia (texto exacto en 060).
- §7: `canvas` reemplaza a `draw`. §8: `lienzo.md` reemplaza a la guía de dibujo. §9.4: disparo por `onUserIdle` a 6 s, `buddy.reading`, modelo elegido por el portero. §16: el portero Haiku.
- Seguridad: la frontera del iframe de 061, copiada tal cual.
- `CLAUDE.md`: la regla «Todo SVG de la IA se sanitiza antes de guardarse o mostrarse» pasa a «Todo SVG de la IA se sanitiza; todo HTML de la IA se muestra solo dentro del iframe aislado de SPEC (sin `allow-same-origin`, con CSP sin red) y nunca se inserta en el DOM de Maca».
- `README.md`: el router por defecto es Haiku (usa la cuota de Claude Code); cómo apagarlo (`"router": { "kind": "off" }` en `config.json`).

## Criterios de aceptación

- `grep -n "allow-same-origin" SPEC.md CLAUDE.md` encuentra la regla en ambos.
- Nada en SPEC.md describe como vigente la guía de dibujo, la herramienta `draw` para dibujos nuevos, la barra de formato ni `kind: "off"` como default.
