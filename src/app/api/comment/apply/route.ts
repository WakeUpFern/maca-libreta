import { idParam, notePathParam, route } from "../../../../server/http";
import { startTurn } from "../../../../server/turns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route((request) =>
  startTurn(request, { action: "apply", path: notePathParam(request), commentId: idParam(request) }),
);
