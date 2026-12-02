import { z } from "zod";
import { BuddyHow } from "../../core/router/types";
import { AppConfig, Comment, Drawing, ModelRef, NoteSettings, Range } from "../../core/schemas";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const ErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

const NoteList = z.object({ notes: z.array(z.object({ path: z.string(), updatedAt: z.string() })) });
const NoteDoc = z.object({
  path: z.string(),
  content: z.string(),
  hash: z.string(),
  settings: NoteSettings,
  comments: z.array(Comment.extend({ range: Range.nullable() })),
  drawings: z.array(Drawing.extend({ range: Range.nullable(), svg: z.string() })),
});
const SaveResult = z.object({ hash: z.string() });
const ProviderList = z.object({
  providers: z.array(z.object({ id: z.string(), configured: z.boolean(), models: z.array(z.string()).optional() })),
});

export type ProviderEntry = z.infer<typeof ProviderList>["providers"][number];
export type NoteSettingsPatch = { mode?: NoteSettings["mode"]; instructions?: string; model?: ModelRef | null };

export type NoteEntry = z.infer<typeof NoteList>["notes"][number];
export type NoteDoc = z.infer<typeof NoteDoc>;

async function request<T>(url: string, schema: z.ZodType<T> | null, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError(0, "network", "No pude conectar con el servidor. Revisa que siga en marcha y vuelve a intentarlo.");
  }
  if (!response.ok) {
    const body = ErrorBody.safeParse(await response.json().catch(() => null));
    throw new ApiError(
      response.status,
      body.success ? body.data.error.code : "unknown",
      body.success ? body.data.error.message : "El servidor respondió con un error inesperado.",
    );
  }
  if (schema === null) return undefined as T;
  return schema.parse(await response.json());
}

const query = (path: string) => `?path=${encodeURIComponent(path)}`;
const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function listNotes(): Promise<NoteEntry[]> {
  return (await request("/api/notes", NoteList)).notes;
}

export function getNote(path: string): Promise<NoteDoc> {
  return request(`/api/note${query(path)}`, NoteDoc);
}

export function createNote(path: string, content = ""): Promise<NoteDoc> {
  return request("/api/notes", NoteDoc, jsonInit("POST", { path, content }));
}

export async function saveNote(path: string, content: string, baseHash: string): Promise<string> {
  const result = await request(`/api/note${query(path)}`, SaveResult, jsonInit("PUT", { content, baseHash }));
  return result.hash;
}

export function renameNote(path: string, newPath: string): Promise<NoteDoc> {
  return request(`/api/note/rename${query(path)}`, NoteDoc, jsonInit("POST", { newPath }));
}

export function deleteNote(path: string): Promise<void> {
  return request(`/api/note${query(path)}`, null, { method: "DELETE" });
}

export function saveNoteOnLeave(path: string, content: string, baseHash: string): void {
  void fetch(`/api/note${query(path)}`, { ...jsonInit("PUT", { content, baseHash }), keepalive: true }).catch(
    () => undefined,
  );
}

export function resolveComment(path: string, id: string): Promise<Comment> {
  return request(`/api/comment/resolve${query(path)}&id=${encodeURIComponent(id)}`, Comment, { method: "POST" });
}

export function reopenComment(path: string, id: string): Promise<Comment> {
  return request(`/api/comment/reopen${query(path)}&id=${encodeURIComponent(id)}`, Comment, { method: "POST" });
}

export function replyComment(path: string, id: string, body: string): Promise<Comment> {
  return request(
    `/api/comment/reply${query(path)}&id=${encodeURIComponent(id)}`,
    Comment,
    jsonInit("POST", { body, askAi: false }),
  );
}

export function markUnhelpful(path: string, id: string): Promise<void> {
  return request(`/api/comment/unhelpful${query(path)}&id=${encodeURIComponent(id)}`, null, { method: "POST" });
}

export const replyWithAiUrl = (path: string, id: string) => `/api/comment/reply${query(path)}&id=${encodeURIComponent(id)}`;
export const applyUrl = (path: string, id: string) => `/api/comment/apply${query(path)}&id=${encodeURIComponent(id)}`;


export async function getProviders(): Promise<ProviderEntry[]> {
  return (await request("/api/providers", ProviderList)).providers;
}

export function getConfig(): Promise<AppConfig> {
  return request("/api/config", AppConfig);
}

export function putConfig(config: AppConfig): Promise<AppConfig> {
  return request("/api/config", AppConfig, jsonInit("PUT", config));
}

export function saveNoteSettings(path: string, patch: NoteSettingsPatch): Promise<NoteSettings> {
  return request(`/api/note/settings${query(path)}`, NoteSettings, jsonInit("PUT", patch));
}

const MemoryDoc = z.object({ memory: z.string().nullable(), persona: z.string().nullable() });
const MemorySaved = z.object({ sha: z.string().nullable() });

export type MemoryDoc = z.infer<typeof MemoryDoc>;

export function getMemory(folder: string): Promise<MemoryDoc> {
  return request(`/api/memory?folder=${encodeURIComponent(folder)}`, MemoryDoc);
}

export async function saveMemory(kind: "memory" | "persona", folder: string, content: string): Promise<void> {
  await request("/api/memory", MemorySaved, jsonInit("PUT", { kind, folder, content }));
}

const DecisionView = z.object({
  at: z.string(),
  intervene: z.boolean(),
  how: BuddyHow,
  confidence: z.number(),
  reason: z.string(),
  commentIds: z.array(z.string()),
  outcome: z.string(),
});
const BuddyDecisions = z.object({ decisions: z.array(DecisionView) });
const BuddyStatus = z.object({
  kind: z.enum(["laya", "jev"]),
  configured: z.boolean(),
  reachable: z.boolean().nullable(),
});

export type DecisionView = z.infer<typeof DecisionView>;
export type BuddyStatus = z.infer<typeof BuddyStatus>;

export async function getBuddyDecisions(path: string): Promise<DecisionView[]> {
  return (await request(`/api/buddy/decisions${query(path)}`, BuddyDecisions)).decisions;
}

export function getBuddyStatus(kind: "laya" | "jev"): Promise<BuddyStatus> {
  return request(`/api/buddy/status?kind=${kind}`, BuddyStatus);
}
