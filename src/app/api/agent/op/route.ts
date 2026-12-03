import { z } from "zod";
import { applyExternal, type ExternalOp } from "../../../../core/agent/external";
import { toolSchemas } from "../../../../core/schemas";
import { requireAgent } from "../../../../server/agent-guard";
import { getContext } from "../../../../server/context";
import { HttpError, json, readJson, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const op = <T extends ExternalOp["tool"]>(tool: T) => z.object({ tool: z.literal(tool), input: toolSchemas[tool] });

const OpBody = z.discriminatedUnion("tool", [
  op("comment"),
  op("reply_comment"),
  op("replace"),
  op("insert_after"),
  op("insert_before"),
  op("delete"),
]);

export const POST = route(async (request) => {
  const agent = requireAgent(request);
  const { repo } = await getContext();
  const path = new URL(request.url).searchParams.get("path");
  if (path === null || path === "") throw new HttpError(400, "invalid_request", "falta el parámetro path");
  const body = await readJson(request, OpBody);
  const result = await applyExternal({ repo, path, op: body as ExternalOp, agent });
  if (result.ok) return json({ sha: result.sha, output: result.output });
  const prefix = `${result.code}: `;
  const message = result.message.startsWith(prefix) ? result.message.slice(prefix.length) : result.message;
  return json({ error: { code: result.code, message } }, result.code === "note_not_found" ? 404 : 422);
});
