import { z } from "zod";
import type { ExternalOp } from "../core/agent/external";

export class MacaError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "MacaError";
  }
}

const Mode = z.enum(["write", "comment"]);

const NotesResponse = z.object({
  notes: z.array(z.object({ path: z.string(), updatedAt: z.string(), mode: Mode })),
});

const NoteResponse = z.object({
  path: z.string(),
  content: z.string(),
  mode: Mode,
  comments: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      quote: z.string(),
      status: z.string(),
      thread: z.array(z.object({ author: z.string(), body: z.string() })),
    }),
  ),
});

const SearchResponse = z.object({
  hits: z.array(z.object({ path: z.string(), line: z.number(), snippet: z.string() })),
});

const OpResponse = z.object({ sha: z.string(), output: z.unknown() });
const CreateResponse = z.object({ path: z.string(), sha: z.string() });
const ErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export type NotesList = z.infer<typeof NotesResponse>;
export type NoteDetail = z.infer<typeof NoteResponse>;
export type SearchResult = z.infer<typeof SearchResponse>;
export type OpResult = z.infer<typeof OpResponse>;
export type CreateResult = z.infer<typeof CreateResponse>;

export type MacaClient = {
  listNotes(): Promise<NotesList>;
  readNote(path: string): Promise<NoteDetail>;
  search(query: string, limit?: number): Promise<SearchResult>;
  applyOp(path: string, op: ExternalOp): Promise<OpResult>;
  createNote(path: string, content: string): Promise<CreateResult>;
};

export function macaClient(opts: {
  baseUrl: string;
  agent: string;
  fetch?: typeof fetch;
}): MacaClient {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/+$/, "");

  async function call<T>(
    route: string,
    schema: z.ZodType<T>,
    init?: { method: "POST"; body: unknown },
  ): Promise<T> {
    const headers: Record<string, string> = { "X-Maca-Agent": opts.agent };
    if (init) headers["Content-Type"] = "application/json";

    let res: Response;
    try {
      res = await doFetch(`${base}${route}`, {
        method: init?.method ?? "GET",
        headers,
        body: init ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      throw new MacaError(
        "maca_offline",
        `Maca no está corriendo en ${opts.baseUrl}. Ábrela con \`pnpm start\`.`,
        0,
      );
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new MacaError("invalid_response", "Maca respondió algo que no es JSON.", res.status);
    }

    if (!res.ok) {
      const err = ErrorBody.safeParse(json);
      if (err.success) {
        throw new MacaError(err.data.error.code, err.data.error.message, res.status);
      }
      throw new MacaError(
        "invalid_response",
        `Maca respondió con el estado ${res.status} y un cuerpo inesperado.`,
        res.status,
      );
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new MacaError(
        "invalid_response",
        "Maca respondió con una forma que no se reconoce.",
        res.status,
      );
    }
    return parsed.data;
  }

  const q = encodeURIComponent;
  return {
    listNotes: () => call("/api/agent/notes", NotesResponse),
    readNote: (path) => call(`/api/agent/note?path=${q(path)}`, NoteResponse),
    search: (query, limit) =>
      call(
        `/api/agent/search?q=${q(query)}${limit === undefined ? "" : `&limit=${limit}`}`,
        SearchResponse,
      ),
    applyOp: (path, op) =>
      call(`/api/agent/op?path=${q(path)}`, OpResponse, { method: "POST", body: op }),
    createNote: (path, content) =>
      call("/api/agent/notes", CreateResponse, { method: "POST", body: { path, content } }),
  };
}
