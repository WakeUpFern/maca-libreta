import { httpRouter } from "./http";
import type { DecisionRouter } from "./types";

export function layaRouter(opts: {
  url: string;
  apiKey?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  threshold?: number;
}): DecisionRouter {
  return httpRouter({ name: "laya", ...opts });
}
