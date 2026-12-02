import type { AppConfig } from "../schemas";
import { jevRouter } from "./jev";
import { layaRouter } from "./laya";
import type { DecisionRouter } from "./types";

export * from "./decision-log";
export { SILENT } from "./http";
export { buddyQuestions, buildState } from "./questions";
export { layaRouter, jevRouter };
export * from "./types";

export function routerFromConfig(config: AppConfig, env: NodeJS.ProcessEnv): DecisionRouter | null {
  const { kind, threshold, timeoutMs } = config.router;
  if (kind === "off") return null;
  const url = env.MACA_ROUTER_URL;
  if (!url) return null;
  const apiKey = env.MACA_ROUTER_KEY || undefined;
  if (kind === "jev") return apiKey ? jevRouter({ url, apiKey, timeoutMs, threshold }) : null;
  return layaRouter({ url, apiKey, timeoutMs, threshold });
}
