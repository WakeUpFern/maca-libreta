import { updateComment } from "../../../../server/comments";
import { getContext } from "../../../../server/context";
import { markResolved } from "../../../../server/decisions";
import { idParam, json, notePathParam, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (request) => {
  const context = await getContext();
  const path = notePathParam(request);
  const id = idParam(request);
  let seen: { content: string; anchorText: string } | undefined;
  const comment = await updateComment(context, path, id, `docs: resuelve un comentario en ${path}`, (current, content) => {
    seen = { content, anchorText: current.anchor.exact };
    return { ...current, status: "resolved", resolvedAt: new Date().toISOString() };
  });
  if (seen) await markResolved(context, path, id, seen.content, seen.anchorText);
  return json(comment);
});
