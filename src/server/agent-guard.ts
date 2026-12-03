import { HttpError } from "./http";

const AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** Exige `X-Maca-Agent` válido y ninguna cabecera `Origin` (S31). Devuelve el nombre del agente. */
export function requireAgent(request: Request): string {
  const name = request.headers.get("x-maca-agent");
  if (name === null || !AGENT_NAME.test(name)) {
    throw new HttpError(403, "agent_required", "falta el header X-Maca-Agent o no es válido");
  }
  if (request.headers.has("origin")) {
    throw new HttpError(403, "origin_forbidden", "las rutas del agente no aceptan peticiones con Origin");
  }
  return name;
}
