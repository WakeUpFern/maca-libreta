import { currentRouterKind, RouterKindQuery, routerStatus } from "../../../../server/buddy-status";
import { getContext } from "../../../../server/context";
import { HttpError, json, route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** `GET /api/buddy/status?kind=laya|jev`: si el router está configurado y, con Laya, si responde. Sin `kind`, el de la config. */
export const GET = route(async (request) => {
  const context = await getContext();
  const raw = new URL(request.url).searchParams.get("kind");
  const parsed = raw === null ? undefined : RouterKindQuery.safeParse(raw);
  if (parsed && !parsed.success) throw new HttpError(400, "invalid_kind", "kind debe ser laya o jev");
  const kind = parsed?.data ?? currentRouterKind(context.config);
  return json({ kind, ...(await routerStatus(kind, process.env)) });
});
