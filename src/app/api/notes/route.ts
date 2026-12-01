import { z } from "zod";
import { loadNoteView } from "../../../core/note-view";
import { NotePath } from "../../../core/schemas";
import { getContext } from "../../../server/context";
import { json, readJson, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateNote = z.object({ path: NotePath, content: z.string().default("") });

export const GET = route(async () => {
  const { repo } = await getContext();
  return json({ notes: await repo.listNotes() });
});

export const POST = route(async (request) => {
  const { repo } = await getContext();
  const body = await readJson(request, CreateNote);
  await repo.createNote(body.path, body.content);
  return json(await loadNoteView(repo, body.path), 201);
});
