import { z } from "zod";
import type { DecisionRecord } from "../core/router";
import type { AppConfig } from "../core/schemas";
import type { AppContext } from "./context";
import { decisionLogOf } from "./decisions";

export const RouterKindQuery = z.enum(["laya", "jev"]);
export type RouterKindQuery = z.infer<typeof RouterKindQuery>;
export type RouterStatus = { configured: boolean; reachable: boolean | null };

const PROBE_TIMEOUT_MS = 2000;
export const RECENT_DECISIONS = 20;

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

export type DecisionView = Pick<DecisionRecord["decision"], "intervene" | "how" | "confidence" | "reason"> & {
  at: string;
  commentIds: string[];
  outcome: DecisionRecord["outcome"];
};

/** Las últimas decisiones del router sobre una nota, de la más reciente a la más antigua. */
export async function recentDecisions(context: AppContext, notePath: string): Promise<DecisionView[]> {
  const all = await decisionLogOf(context).list();
  return all
    .filter((record) => record.notePath === notePath)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, RECENT_DECISIONS)
    .map(({ at, decision, commentIds, outcome }) => ({
      at,
      intervene: decision.intervene,
      how: decision.how,
      confidence: decision.confidence,
      reason: decision.reason,
      commentIds,
      outcome,
    }));
}
