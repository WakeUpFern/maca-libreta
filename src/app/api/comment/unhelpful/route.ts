import { getContext } from "../../../../server/context";
import { decisionLogOf } from "../../../../server/decisions";
import { HttpError, idParam, json, notePathParam, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** «Esto no ayudó»: marca como `dismissed` la decisión del router que originó el comentario proactivo. */
export const POST = route(async (request) => {
  const context = await getContext();
  const path = notePathParam(request);
  const id = idParam(request);
  const result = await decisionLogOf(context).mark(path, id, "dismissed");
  if (result === null) throw new HttpError(404, "decision_not_found", `el comentario ${id} no viene de una decisión del router`);
  return json({ commentId: id, outcome: "dismissed", changed: result.changed });
});
