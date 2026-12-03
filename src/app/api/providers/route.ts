import { z } from "zod";
import { providerStatus } from "../../../core/providers";
import type { ProviderConfig } from "../../../core/schemas";
import { getContext } from "../../../server/context";
import { claudeCodeStatus } from "../../../server/engines/claude-code";
import { json, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OLLAMA_TIMEOUT_MS = 2000;
const OllamaTags = z.object({ models: z.array(z.object({ name: z.string() })) });

async function ollamaModels(provider: Extract<ProviderConfig, { kind: "ollama" }>): Promise<string[] | undefined> {
  try {
    const response = await fetch(new URL("/api/tags", provider.baseURL), {
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
    });
    if (!response.ok) return undefined;
    return OllamaTags.parse(await response.json()).models.map((model) => model.name);
  } catch {
    return undefined;
  }
}

export const GET = route(async () => {
  const { config } = await getContext();
  const status = providerStatus(config.providers);
  const providers = await Promise.all(
    config.providers.map(async (provider) => {
      if (provider.kind === "claude-code") {
        return { id: provider.id, configured: (await claudeCodeStatus()).available, models: provider.models };
      }
      const configured = status.find((entry) => entry.id === provider.id)?.configured ?? false;
      const models = provider.kind === "ollama" ? await ollamaModels(provider) : provider.models.length > 0 ? provider.models : undefined;
      return { id: provider.id, configured, ...(models ? { models } : {}) };
    }),
  );
  return json({ providers });
});
