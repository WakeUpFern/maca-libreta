import { z } from "zod";
import type { AppConfig } from "../core/schemas";

export const RouterKindQuery = z.enum(["laya", "jev"]);
export type RouterKindQuery = z.infer<typeof RouterKindQuery>;
export type RouterStatus = { configured: boolean; reachable: boolean | null };

const PROBE_TIMEOUT_MS = 2000;

/**
 * Si el router de ese tipo podría usarse y, para Laya, si contesta en `/health` (no pide clave).
 * Jev es un servicio externo sin sondeo: `reachable` queda en null.
 */
export async function routerStatus(
  kind: RouterKindQuery,
  env: Readonly<Record<string, string | undefined>>,
  doFetch: typeof fetch = fetch,
): Promise<RouterStatus> {
  const url = env.MACA_ROUTER_URL;
  if (!url) return { configured: false, reachable: null };
  if (kind === "jev") return { configured: Boolean(env.MACA_ROUTER_KEY), reachable: null };
  try {
    const response = await doFetch(`${url.replace(/\/+$/, "")}/health`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return { configured: true, reachable: response.ok };
  } catch {
    return { configured: true, reachable: false };
  }
}

export function currentRouterKind(config: Pick<AppConfig, "router">): RouterKindQuery {
  return config.router.kind === "jev" ? "jev" : "laya";
}
