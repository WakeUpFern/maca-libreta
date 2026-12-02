import { getContext } from "../../../../server/context";
import { decisionLogOf } from "../../../../server/decisions";
import { route } from "../../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** CSV `state,intervenir,como` para `laya fit` (ver docs/router/afinar.md). */
export const GET = route(async () => {
  const csv = await decisionLogOf(await getContext()).dataset();
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="router-dataset.csv"',
      "cache-control": "no-store",
    },
  });
});
