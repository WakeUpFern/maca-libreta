import { recentDecisions } from "../../../../server/buddy-status";
import { getContext } from "../../../../server/context";
import { json, notePathParam, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** `GET /api/buddy/decisions?path=`: las últimas 20 decisiones registradas del router sobre la nota. */
export const GET = route(async (request) => {
  const path = notePathParam(request);
  return json({ decisions: await recentDecisions(await getContext(), path) });
});
