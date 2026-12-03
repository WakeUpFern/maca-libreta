import { loadNoteView } from "../../../../core/note-view";
import { requireAgent } from "../../../../server/agent-guard";
import { getContext } from "../../../../server/context";
import { HttpError, json, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (request) => {
  requireAgent(request);
  const { repo } = await getContext();
  const path = new URL(request.url).searchParams.get("path");
  if (path === null || path === "") throw new HttpError(400, "invalid_request", "falta el parámetro path");
  const view = await loadNoteView(repo, path);
  return json({
    path: view.path,
    content: view.content,
    mode: view.settings.mode,
    comments: view.comments
      .filter((comment) => comment.status === "open" || comment.status === "orphaned")
      .map((comment) => ({
        id: comment.id,
        kind: comment.kind,
        quote: comment.anchor.exact,
        status: comment.status,
        thread: comment.thread.map(({ author, body }) => ({ author, body })),
      })),
  });
});
