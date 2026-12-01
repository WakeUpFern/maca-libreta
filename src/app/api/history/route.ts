import { z } from "zod";
import { getContext } from "../../../server/context";
import { json, notePathParam, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Limit = z.coerce.number().int().min(1).max(500).default(50);

export const GET = route(async (request) => {
  const { repo } = await getContext();
  const path = notePathParam(request);
  const limit = Limit.parse(new URL(request.url).searchParams.get("limit") ?? undefined);
  return json({ commits: await repo.history(path, limit) });
});
