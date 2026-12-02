import { z } from "zod";
import { loadNoteView } from "../../../core/note-view";
import { ensureBuddy } from "../../../server/buddy";
import { getContext } from "../../../server/context";
import { json, notePathParam, readJson, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SaveNote = z.object({ content: z.string(), baseHash: z.string().min(1) });

export const GET = route(async (request) => {
  const { repo } = await getContext();
  return json(await loadNoteView(repo, notePathParam(request)));
});

export const PUT = route(async (request) => {
  const context = await getContext();
  const { repo } = context;
  ensureBuddy(context);
  const path = notePathParam(request);
  const body = await readJson(request, SaveNote);
  return json(await repo.saveNote(path, body.content, body.baseHash));
});

export const DELETE = route(async (request) => {
  const { repo } = await getContext();
  await repo.deleteNote(notePathParam(request));
  return new Response(null, { status: 204 });
});
