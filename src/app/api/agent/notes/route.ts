import { z } from "zod";
import { createNoteAsAgent } from "../../../../core/agent/external";
import { normalizeNotePath } from "../../../../core/paths";
import { requireAgent } from "../../../../server/agent-guard";
import { getContext } from "../../../../server/context";
import { json, readJson, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateNote = z.object({ path: z.string().min(1), content: z.string().default("") });

export const GET = route(async (request) => {
  requireAgent(request);
  const { repo } = await getContext();
  const notes = await repo.listNotes();
  return json({ notes });
});

export const POST = route(async (request) => {
  const agent = requireAgent(request);
  const { repo } = await getContext();
  const body = await readJson(request, CreateNote);
  const { sha } = await createNoteAsAgent(repo, body.path, body.content, agent);
  return json({ path: normalizeNotePath(body.path), sha }, 201);
});
