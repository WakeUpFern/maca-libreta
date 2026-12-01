import { AppConfig } from "../../../core/schemas";
import { CONFIG_PATH, getContext } from "../../../server/context";
import { json, readJson, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => json((await getContext()).config));

export const PUT = route(async (request) => {
  const context = await getContext();
  const config = await readJson(request, AppConfig);
  await context.repo.commitFiles(
    [{ path: CONFIG_PATH, content: `${JSON.stringify(config, null, 2)}\n` }],
    config.user,
    "docs: actualiza config",
  );
  context.config = config;
  return json(config);
});
