# 037 — `DecisionRouter`: clientes de Laya y Jev

**Estado:** integrado (b72fcbb)
**Modelo asignado:** sonnet (dos clientes detrás de una interfaz, con validación y fallos)
**Historial:**
- Intento 1 (sonnet, rama `task/037-decision-router` @ 32f0e55): el worktree arrancó de un `main` viejo, sin el spike 035 ni el ticket ajustado; inventó el esquema de petición/respuesta y usó umbral 0.7 sobre `intervenir`. Los criterios pasaron, pero con el contrato equivocado. Feedback (ronda única): rebasa la rama sobre el `main` actual, lee `docs/router/laya-spike.md` §6 y el ticket tal como está hoy, y reemplaza el esquema Zod, la petición (`POST {url}/v1/systemone`, cuerpo `{state, questions}`), la regla de decisión (`como` + `answer_confidence` ≥ 0.6, `abstain`/`route` opcionales) y el texto de SPEC §16. Conserva la estructura de archivos y las pruebas que sigan valiendo; reescribe las demás con respuestas reales del spike. El ticket no era ambiguo: fue un problema de base del worktree.
**Plan:** `docs/plan-buddy.md`, meta 3, supuestos S22 y S23

## Objetivo

Una interfaz única para preguntar al router si Maca interviene y cómo, con implementaciones para Laya y Jev intercambiables por configuración y «callar» como respuesta ante cualquier fallo o duda.

## Contexto

- `docs/router/laya-spike.md` (035): esquemas exactos de petición y respuesta
- `src/core/rate-limit.ts` (estilo de `fetch` inyectable), `src/core/log.ts` (`redact`)
- `src/core/schemas.ts` (`AppConfig`)

## Interfaz exacta

`src/core/router/` (nuevo):

```ts
// types.ts
export const BuddyHow = z.enum(["explicar", "cuestionar", "dibujar", "sugerir", "callar"]);
export type RouterInput = { diff: string; persona: string; memoria: string; notePath: string };
export type RouterDecision = {
  intervene: boolean;
  how: z.infer<typeof BuddyHow>;
  confidence: number;          // probabilidad de intervenir
  route: "auto" | "review";
  reason: string;              // corto, en español, para mostrar en depuración
  raw?: unknown;               // respuesta original, sin secretos
};
export interface DecisionRouter { readonly name: string; decide(input: RouterInput, signal?: AbortSignal): Promise<RouterDecision> }

// questions.ts — las preguntas del spike, en un solo lugar
export function buddyQuestions(): Record<string, unknown>;
export function buildState(input: RouterInput, maxChars?: number): string; // diff recortado + índices, máx. 6000 caracteres por defecto

// laya.ts / jev.ts
export function layaRouter(opts: { url: string; apiKey?: string; fetch?: typeof fetch; timeoutMs?: number }): DecisionRouter;
export function jevRouter(opts: { url: string; apiKey: string; fetch?: typeof fetch; timeoutMs?: number }): DecisionRouter;

// index.ts
export function routerFromConfig(config: AppConfig, env: NodeJS.ProcessEnv): DecisionRouter | null; // null si está apagado
export const SILENT: (reason: string) => RouterDecision;
```

- Respuesta validada con Zod. Respuesta inválida, error de red, `timeoutMs` (default 3000) vencido, `abstain` o `route: "review"` → `intervene: false`, `how: "callar"`, con `reason` que lo explique.
- **Regla de decisión (ajustada tras el spike 035, §6).** El encoder de `laya-serve` no separa `intervenir` en frío (0–0.02 en los 10 diffs) y no devuelve `abstain`, `prediction_set` ni `route`: esos campos son opcionales en el esquema. `intervene` es true solo si `como.choice` ≠ `callar` **y** `como.answer_confidence` ≥ `threshold` (config, default 0.6) **y** no hay `abstain: true` ni `route: "review"` (cuando existen). La probabilidad de `intervenir` queda en `confidence` como señal secundaria, sin umbral. No presentar el umbral como calibrado.
- `como.choice` debe ser una de las cinco claves enviadas; si no, callar.
- Petición: `POST {url}/v1/systemone`, `Authorization: Bearer` solo si hay clave. Los esquemas Zod de petición y respuesta están en `docs/router/laya-spike.md` §6: úsalos tal cual.
- Jev no se pudo probar con clave real en el spike: su cliente sigue el protocolo documentado y se prueba solo con `fetch` falso; márcalo así en el reporte.
- La API key nunca sale en logs (`redact`).
- `AppConfig` suma `router: { kind: "off" | "laya" | "jev" (default "off"), threshold: number (0.5–0.99, default 0.7), timeoutMs?: number }`. URL y key salen del entorno (`MACA_ROUTER_URL`, `MACA_ROUTER_KEY`), nunca del config.

## Criterios de aceptación

`tests/core/router/*.test.ts` con `fetch` falso: respuesta típica de Laya y de Jev → decisión correcta; umbral; `abstain`; `review`; JSON inválido; 500; tiempo vencido; `buildState` recorta y conserva el inicio del diff; la key no aparece en el log.
`SPEC.md` suma §16 «Router del buddy».
`pnpm typecheck` y `pnpm test` en verde.

## Fuera de alcance

- Cuándo se llama (038), registro de resultados (039), interfaz (040).
