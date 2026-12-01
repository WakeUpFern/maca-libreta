import { resolveAnchor } from "../../../../core/anchoring";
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
    `docs: reabre un comentario en ${path}`,
    ({ resolvedAt: _resolvedAt, ...current }, content) => ({
      ...current,
      status: resolveAnchor(content, current.anchor) === null ? "orphaned" : "open",
    }),
  );
  return json(comment);
});
