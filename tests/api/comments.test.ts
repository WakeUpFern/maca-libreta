import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as apply } from "../../src/app/api/comment/apply/route";
import { POST as reopen } from "../../src/app/api/comment/reopen/route";
import { POST as reply } from "../../src/app/api/comment/reply/route";
import { POST as resolve } from "../../src/app/api/comment/resolve/route";
import { GET as getNote, PUT as putNote } from "../../src/app/api/note/route";
import { PUT as putSettings } from "../../src/app/api/note/settings/route";
import { POST as createNote } from "../../src/app/api/notes/route";
import { POST as postTurn } from "../../src/app/api/turn/route";
import { Comment, NoteView } from "../../src/core/schemas";
import { createMockEngine, MOCK_MODEL_REF } from "../../src/server/mock-model";
import { engineOf, notePath, openVault, readEvents, request, scripted, type Vault } from "./helpers";

const NOTE = "n.md";
const TEXT = "# T\n\nEl gato negro duerme aquí.\n";
let vault: Vault;
let commentId: string;

const q = `path=${notePath(NOTE)}`;

async function view(): Promise<NoteView> {
  return NoteView.parse(await (await getNote(request("GET", `/api/note?${q}`))).json());
}

beforeEach(async () => {
  vault = await openVault();
  Object.assign(vault.context, { makeEngine: createMockEngine(vault.repo), forcedModel: MOCK_MODEL_REF });
  await createNote(request("POST", "/api/notes", { path: NOTE, content: TEXT }));
  await readEvents(await postTurn(request("POST", "/api/turn", { action: "think", path: NOTE })));
  commentId = (await view()).comments[0]?.id ?? "";
});
afterEach(() => vault.cleanup());

describe("comentarios por API", () => {
  it("reply sin IA agrega el mensaje del usuario y responde JSON", async () => {
    const response = await reply(request("POST", `/api/comment/reply?${q}&id=${commentId}`, { body: "gracias", askAi: false }));
    expect(response.status).toBe(200);
    const comment = Comment.parse(await response.json());
    expect(comment.thread.at(-1)).toMatchObject({ author: "Fer", body: "gracias" });
  });

  it("reply con IA agrega el mensaje y responde SSE con la respuesta del modelo", async () => {
    const response = await reply(request("POST", `/api/comment/reply?${q}&id=${commentId}`, { body: "¿y si no?", askAi: true }));
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const events = await readEvents(response);
    expect(events.map((event) => event.type)).toContain("comment.replied");
    const thread = (await view()).comments[0]?.thread.map((message) => message.body);
    expect(thread?.[1]).toBe("¿y si no?");
    expect(thread).toHaveLength(3);
  });

  it("resolve y reopen cambian el estado", async () => {
    const resolved = Comment.parse(await (await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`))).json());
    expect(resolved.status).toBe("resolved");
    expect(resolved.resolvedAt).toBeDefined();
    const reopened = Comment.parse(await (await reopen(request("POST", `/api/comment/reopen?${q}&id=${commentId}`))).json());
    expect(reopened.status).toBe("open");
    expect(reopened.resolvedAt).toBeUndefined();
  });

  it("reopen de un comentario cuyo texto ya no existe lo deja huérfano", async () => {
    await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`));
    const current = await view();
    await putNote(request("PUT", `/api/note?${q}`, { content: "# T\n\nTexto totalmente distinto.\n", baseHash: current.hash }));
    const reopened = Comment.parse(await (await reopen(request("POST", `/api/comment/reopen?${q}&id=${commentId}`))).json());
    expect(reopened.status).toBe("orphaned");
  });

  it("un comentario inexistente responde 404 comment_not_found", async () => {
    const id = "c_00000000000000000000000000";
    const response = await resolve(request("POST", `/api/comment/resolve?${q}&id=${id}`));
    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("comment_not_found");
    expect((await apply(request("POST", `/api/comment/apply?${q}&id=${id}`))).status).toBe(404);
  });

  it("apply corre un turno apply aunque la nota esté en modo comentar", async () => {
    const events = await readEvents(await apply(request("POST", `/api/comment/apply?${q}&id=${commentId}`)));
    expect(events[0]).toMatchObject({ type: "turn.start", action: "apply", mode: "apply" });
  });
});

describe("mutaciones durante un turno", () => {
  it("reply sin IA, resolve, reopen y settings responden 409 turn_in_progress si hay un turno en curso", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    Object.assign(vault.context, { makeEngine: () => engineOf(scripted([[]], () => gate)) });
    const running = await postTurn(request("POST", "/api/turn", { action: "think", path: NOTE }));
    const responses = [
      await reply(request("POST", `/api/comment/reply?${q}&id=${commentId}`, { body: "x", askAi: false })),
      await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`)),
      await reopen(request("POST", `/api/comment/reopen?${q}&id=${commentId}`)),
      await putSettings(request("PUT", `/api/note/settings?${q}`, { instructions: "x" })),
    ];
    for (const response of responses) {
      expect(response.status).toBe(409);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe("turn_in_progress");
    }
    release();
    await readEvents(running);
  });
});
