import { updateComment } from "../../../../server/comments";
import { getContext } from "../../../../server/context";
import { idParam, json, notePathParam, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (request) => {
  const context = await getContext();
  const path = notePathParam(request);
  const comment = await updateComment(
    context,
    path,
    idParam(request),
    `docs: resuelve un comentario en ${path}`,
    (current) => ({ ...current, status: "resolved", resolvedAt: new Date().toISOString() }),
  );
  return json(comment);
});
