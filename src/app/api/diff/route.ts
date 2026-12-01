import { z } from "zod";
import { getContext } from "../../../server/context";
import { json, notePathParam, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Sha = z.string().regex(/^[0-9a-f]{7,40}$/);

export const GET = route(async (request) => {
  const { repo } = await getContext();
  const path = notePathParam(request);
  const sha = Sha.parse(new URL(request.url).searchParams.get("sha"));
  return json(await repo.diff(sha, path));
});
