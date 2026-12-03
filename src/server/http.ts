import { ZodError, type z } from "zod";
import { log, redact } from "../core/log";
import { RepoError } from "../core/notes-repo";
import { InvalidPathError } from "../core/paths";
import { ProviderError } from "../core/providers";
import { NotePath } from "../core/schemas";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const REPO_STATUS: Record<string, number> = {
  not_found: 404,
  already_exists: 409,
  note_exists: 409,
  hash_mismatch: 409,
  turn_in_progress: 409,
  repo_busy: 409,
  revert_conflict: 409,
  invalid_meta: 500,
};

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function describeIssues(error: ZodError): string {
  return error.issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
}

/** Mapea errores conocidos a `{ error: { code, message } }`. Nunca incluye stack ni headers. */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return json({ error: { code: error.code, message: redact(error.message) } }, error.status);
  }
  if (error instanceof RepoError) {
    const status = REPO_STATUS[error.code] ?? 500;
    const body: { error: { code: string; message: string }; patch?: string } = {
      error: { code: error.code, message: redact(error.message) },
    };
    if (error.code === "revert_conflict" && typeof error.detail === "string") body.patch = error.detail;
    return json(body, status);
  }
  if (error instanceof ProviderError) {
    return json({ error: { code: error.code, message: redact(error.message) } }, 400);
  }
  if (error instanceof InvalidPathError) {
    return json({ error: { code: "invalid_path", message: redact(error.message) } }, 400);
  }
  if (error instanceof ZodError) {
    return json({ error: { code: "invalid_request", message: redact(describeIssues(error)) } }, 400);
  }
  log.error("error interno en la API", { message: error instanceof Error ? error.message : String(error) });
  return json({ error: { code: "internal", message: "error interno del servidor" } }, 500);
}

type Handler = (request: Request) => Promise<Response>;

export function route(handler: Handler): Handler {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError(400, "invalid_json", "el cuerpo no es JSON válido");
  }
  return schema.parse(raw);
}

export function notePathParam(request: Request): string {
  return NotePath.parse(new URL(request.url).searchParams.get("path"));
}

export function idParam(request: Request): string {
  const id = new URL(request.url).searchParams.get("id");
  if (id === null || id === "") throw new HttpError(400, "invalid_request", "falta el parámetro id");
  return id;
}
