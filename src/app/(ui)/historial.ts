import { z } from "zod";
import { CommitInfo } from "../../core/schemas";
import { ApiError } from "./api";

const HistoryBody = z.object({ commits: z.array(CommitInfo) });
const DiffBody = z.object({ sha: z.string(), patch: z.string(), files: z.array(z.string()) });
const RevertBody = z.object({ sha: z.string() });
const ErrorBody = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
  patch: z.string().optional(),
});

export type Commit = z.infer<typeof CommitInfo>;
export type DiffNota = z.infer<typeof DiffBody>;

export class RevertConflict extends ApiError {
  constructor(
    message: string,
    readonly patch: string,
  ) {
    super(409, "revert_conflict", message);
    this.name = "RevertConflict";
  }
}

const query = (path: string) => `path=${encodeURIComponent(path)}`;

async function leer(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

async function fallo(response: Response): Promise<never> {
  const body = ErrorBody.safeParse(await leer(response));
  const code = body.success ? body.data.error.code : "unknown";
  const message = body.success ? body.data.error.message : "El servidor respondió con un error inesperado.";
  if (code === "revert_conflict") throw new RevertConflict(message, body.success ? (body.data.patch ?? "") : "");
  throw new ApiError(response.status, code, message);
}

async function pedir(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError(0, "network", "No pude conectar con el servidor. Revisa que siga en marcha y vuelve a intentarlo.");
  }
}

export async function listarHistorial(path: string): Promise<Commit[]> {
  const response = await pedir(`/api/history?${query(path)}&limit=50`);
  if (!response.ok) await fallo(response);
  return HistoryBody.parse(await leer(response)).commits;
}

export async function pedirDiff(path: string, sha: string): Promise<DiffNota> {
  const response = await pedir(`/api/diff?${query(path)}&sha=${encodeURIComponent(sha)}`);
  if (!response.ok) await fallo(response);
  return DiffBody.parse(await leer(response));
}

export async function revertirCommit(path: string, sha: string): Promise<void> {
  const response = await pedir(`/api/revert?${query(path)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sha }),
  });
  if (!response.ok) await fallo(response);
  RevertBody.parse(await leer(response));
}
