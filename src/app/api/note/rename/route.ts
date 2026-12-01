import { z } from "zod";
import { loadNoteView } from "../../../../core/note-view";
import { NotePath } from "../../../../core/schemas";
import { getContext } from "../../../../server/context";
import { json, notePathParam, readJson, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Rename = z.object({ newPath: NotePath });

export const POST = route(async (request) => {
  const { repo } = await getContext();
  const path = notePathParam(request);
  const body = await readJson(request, Rename);
  await repo.renameNote(path, body.newPath);
  return json(await loadNoteView(repo, body.newPath));
});
