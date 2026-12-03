import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as apply } from "../../src/app/api/comment/apply/route";
import { POST as reply } from "../../src/app/api/comment/reply/route";
import { POST as resolve } from "../../src/app/api/comment/resolve/route";
import { POST as unhelpful } from "../../src/app/api/comment/unhelpful/route";
import { GET as getNote, PUT as putNote } from "../../src/app/api/note/route";
import { POST as createNote } from "../../src/app/api/notes/route";
import { GET as dataset } from "../../src/app/api/router/dataset/route";
import { POST as postTurn } from "../../src/app/api/turn/route";
import type { RouterDecision } from "../../src/core/router";
import { NoteView } from "../../src/core/schemas";
import { decisionLogOf } from "../../src/server/decisions";
import { createMockEngine, MOCK_MODEL_REF } from "../../src/server/mock-model";
import { notePath, openVault, readEvents, request, type Vault } from "./helpers";

const NOTE = "n.md";
const TEXT = "# T\n\nEl gato negro duerme aquí.\n";
const YES: RouterDecision = { intervene: true, how: "explicar", confidence: 0.9, route: "auto", reason: "sí" };
const q = `path=${notePath(NOTE)}`;

let vault: Vault;
let commentId: string;
let passage: string;

async function view(): Promise<NoteView> {
  return NoteView.parse(await (await getNote(request("GET", `/api/note?${q}`))).json());
}

async function outcome(): Promise<string | undefined> {
  return (await decisionLogOf(vault.context).list())[0]?.outcome;
}

beforeEach(async () => {
  vault = await openVault();
  Object.assign(vault.context, { makeEngine: createMockEngine(vault.repo), forcedModel: MOCK_MODEL_REF });
  await createNote(request("POST", "/api/notes", { path: NOTE, content: TEXT }));
  await readEvents(await postTurn(request("POST", "/api/turn", { action: "review", path: NOTE })));
  const comment = (await view()).comments[0];
  commentId = comment?.id ?? "";
  passage = comment?.anchor.exact ?? "";
  await decisionLogOf(vault.context).record({
    notePath: NOTE,
    state: "estado visto por el router",
    decision: YES,
    commentIds: [commentId],
    passages: { [commentId]: passage },
    silent: false,
  });
});
afterEach(() => vault.cleanup());

describe("resultado de las decisiones del router desde la API", () => {
  it("responder en el hilo marca replied", async () => {
    await reply(request("POST", `/api/comment/reply?${q}&id=${commentId}`, { body: "gracias", askAi: false }));
    expect(await outcome()).toBe("replied");
  });

  it("resolver sin tocar el pasaje marca dismissed", async () => {
    await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`));
    expect(await outcome()).toBe("dismissed");
  });

  it("resolver después de editar el pasaje marca accepted", async () => {
    const current = await view();
    await putNote(request("PUT", `/api/note?${q}`, { content: TEXT.replace(passage, "Otro texto."), baseHash: current.hash }));
    await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`));
    expect(await outcome()).toBe("accepted");
  });

  it("aplicar la sugerencia con un turno que termina bien marca accepted", async () => {
    await readEvents(await apply(request("POST", `/api/comment/apply?${q}&id=${commentId}`)));
    expect(await outcome()).toBe("accepted");
  });

  it("«Esto no ayudó» marca dismissed de inmediato, también después de responder", async () => {
    await reply(request("POST", `/api/comment/reply?${q}&id=${commentId}`, { body: "mmm", askAi: false }));
    const response = await unhelpful(request("POST", `/api/comment/unhelpful?${q}&id=${commentId}`));
    expect(await response.json()).toEqual({ commentId, outcome: "dismissed", changed: true });
    expect(await outcome()).toBe("dismissed");
  });

  it("«Esto no ayudó» sobre un comentario sin decisión responde 404", async () => {
    const response = await unhelpful(request("POST", `/api/comment/unhelpful?${q}&id=c_00000000000000000000000000`));
    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("decision_not_found");
  });

  it("resolver un comentario que no viene del router no crea ni cambia registros", async () => {
    await decisionLogOf(vault.context).mark(NOTE, commentId, "accepted");
    await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`));
    expect(await outcome()).toBe("accepted");
    expect(await decisionLogOf(vault.context).list()).toHaveLength(1);
  });

  it("GET /api/router/dataset devuelve el CSV de lo aprendido", async () => {
    await resolve(request("POST", `/api/comment/resolve?${q}&id=${commentId}`));
    const response = await dataset(request("GET", "/api/router/dataset"));
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(await response.text()).toBe("state,intervenir,como\nestado visto por el router,0,callar\n");
  });
});
