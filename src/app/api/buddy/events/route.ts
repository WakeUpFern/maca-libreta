import { buddyEventsResponse, ensureBuddy } from "../../../../server/buddy";
import { getContext } from "../../../../server/context";
import { notePathParam, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (request) => {
  const path = notePathParam(request);
  ensureBuddy(await getContext());
  return buddyEventsResponse(path, request.signal);
});
