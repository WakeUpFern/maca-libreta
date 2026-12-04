import { readFileSync } from "node:fs";
import path from "node:path";
import type { Engine } from "../agent/engine";
import type { AppConfig, ProviderConfig } from "../schemas";
import { HAIKU_MODEL, haikuRouter } from "./haiku";
import { jevRouter } from "./jev";
import { layaRouter } from "./laya";
import type { DecisionRouter } from "./types";

export * from "./decision-log";
export { HAIKU_MODEL, haikuRouter } from "./haiku";
export { SILENT } from "./http";
export { buddyQuestions, buildState } from "./questions";
export { layaRouter, jevRouter };
export * from "./types";

export type ClaudeCodeProvider = Extract<ProviderConfig, { kind: "claude-code" }>;
export type EngineFor = (provider: ClaudeCodeProvider, model: string) => Engine;

// El prompt vive junto a este módulo; se lee desde process.cwd() porque Next lo copia con outputFileTracingIncludes.
let porteroCache: string | undefined;
function porteroPrompt(): string {
  porteroCache ??= readFileSync(path.join(process.cwd(), "src", "core", "router", "portero.md"), "utf8").trim();
  return porteroCache;
}

/** El router de la config. Haiku necesita un proveedor `claude-code` y `engineFor`; sin ellos, `null`. */
export function routerFromConfig(config: AppConfig, env: NodeJS.ProcessEnv, engineFor?: EngineFor): DecisionRouter | null {
  const { kind, threshold, timeoutMs } = config.router;
  if (kind === "off") return null;
  if (kind === "haiku") {
    const provider = config.providers.find((entry): entry is ClaudeCodeProvider => entry.kind === "claude-code");
    if (!provider || !engineFor) return null;
    return haikuRouter({ engine: engineFor(provider, HAIKU_MODEL), system: porteroPrompt() });
  }
  const url = env.MACA_ROUTER_URL;
  if (!url) return null;
  const apiKey = env.MACA_ROUTER_KEY || undefined;
  if (kind === "jev") return apiKey ? jevRouter({ url, apiKey, timeoutMs, threshold }) : null;
  return layaRouter({ url, apiKey, timeoutMs, threshold });
}
