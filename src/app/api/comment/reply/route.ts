import { z } from "zod";
import { updateComment } from "../../../../server/comments";
import { getContext } from "../../../../server/context";
import { markOutcome } from "../../../../server/decisions";
import { idParam, json, notePathParam, readJson, route } from "../../../../server/http";
import { startTurn } from "../../../../server/turns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Reply = z.object({ body: z.string().min(1).max(20_000), askAi: z.boolean() });

export const POST = route(async (request) => {
  const context = await getContext();
  const path = notePathParam(request);
  const id = idParam(request);
  const { body, askAi } = await readJson(request, Reply);
  const comment = await updateComment(context, path, id, `docs: responde un comentario en ${path}`, (current) => ({
    ...current,
    thread: [...current.thread, { author: context.config.user.name, body, at: new Date().toISOString() }],
  }));
  await markOutcome(context, path, id, "replied");
  if (!askAi) return json(comment);
  return startTurn(request, { action: "reply", path, commentId: id });
});
