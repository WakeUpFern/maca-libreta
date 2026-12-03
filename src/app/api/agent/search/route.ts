import { z } from "zod";
import { searchNotes } from "../../../../core/search";
import { requireAgent } from "../../../../server/agent-guard";
import { getContext } from "../../../../server/context";
import { json, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SearchQuery = z.object({
  q: z.string().default(""),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const GET = route(async (request) => {
  requireAgent(request);
  const { repo } = await getContext();
  const params = new URL(request.url).searchParams;
  const query = SearchQuery.parse({ q: params.get("q") ?? undefined, limit: params.get("limit") ?? undefined });
  return json({ hits: await searchNotes(repo, query.q, query.limit === undefined ? {} : { limit: query.limit }) });
});
