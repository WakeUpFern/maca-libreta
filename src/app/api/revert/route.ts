import { z } from "zod";
import { makeReanchorHook } from "../../../core/note-view";
import { isNotePath } from "../../../core/paths";
import { getContext } from "../../../server/context";
import { json, notePathParam, readJson, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Revert = z.object({ sha: z.string().regex(/^[0-9a-f]{7,40}$/) });

export const POST = route(async (request) => {
  const { repo } = await getContext();
  const path = notePathParam(request);
  const { sha } = await readJson(request, Revert);
  const reanchor = makeReanchorHook(repo);
  return json(
    await repo.withLock(() => repo.revert(sha, path, (paths) => reanchor(paths.filter((file) => isNotePath(file))))),
  );
});
