import { TurnRequest } from "../../../core/schemas";
import { readJson, route } from "../../../server/http";
import { startTurn } from "../../../server/turns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (request) => startTurn(request, await readJson(request, TurnRequest)));
