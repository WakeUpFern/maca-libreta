import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getDiff } from "../../src/app/api/diff/route";
import { GET as getHistory } from "../../src/app/api/history/route";
import { GET as getNote, PUT as putNote } from "../../src/app/api/note/route";
import { PUT as putSettings } from "../../src/app/api/note/settings/route";
import { POST as createNote } from "../../src/app/api/notes/route";
import { POST as postRevert } from "../../src/app/api/revert/route";
import { POST as postTurn } from "../../src/app/api/turn/route";
import { type CommitInfo, NoteView } from "../../src/core/schemas";
import { createMockEngine, MOCK_MODEL_REF } from "../../src/server/mock-model";
import { notePath, openVault, readEvents, request, type Vault } from "./helpers";

const NOTE = "n.md";
const TEXT = "# T\n\nEl gato negro duerme aquí. La casa es grande.\n";
const q = `path=${notePath(NOTE)}`;
let vault: Vault;

async function aiCommit(): Promise<string> {
  const events = await readEvents(
    await postTurn(request("POST", "/api/turn", { action: "chat", path: NOTE, message: "mejora" })),
  );
  const commit = events.find((event) => event.type === "commit");
  if (commit?.type !== "commit") throw new Error("el turno no commiteó");
  return commit.sha;
}

beforeEach(async () => {
  vault = await openVault();
  Object.assign(vault.context, { makeEngine: createMockEngine(vault.repo), forcedModel: MOCK_MODEL_REF });
  await createNote(request("POST", "/api/notes", { path: NOTE, content: TEXT }));
  await putSettings(request("PUT", `/api/note/settings?${q}`, { mode: "write" }));
});
afterEach(() => vault.cleanup());

describe("historial y revert por API", () => {
  it("history marca revertible el commit de IA y diff devuelve su patch", async () => {
    const sha = await aiCommit();
    const history = (await (await getHistory(request("GET", `/api/history?${q}&limit=10`))).json()) as { commits: CommitInfo[] };
    expect(history.commits[0]).toMatchObject({ sha, isAi: true, revertible: true });
    const diff = (await (await getDiff(request("GET", `/api/diff?${q}&sha=${sha}`))).json()) as { patch: string; files: string[] };
    expect(diff.files).toEqual([NOTE]);
    expect(diff.patch).toContain("(revisado por el modelo simulado)");
    expect((await getDiff(request("GET", `/api/diff?${q}&sha=zzz`))).status).toBe(400);
  });

  it("revert sin conflicto devuelve el sha nuevo y restaura el texto", async () => {
    const sha = await aiCommit();
    const response = await postRevert(request("POST", `/api/revert?${q}`, { sha }));
    expect(response.status).toBe(200);
    expect(((await response.json()) as { sha: string }).sha).toMatch(/^[0-9a-f]{40}$/);
    expect(await readFile(join(vault.dir, NOTE), "utf8")).toBe(TEXT);
  });

  it("AC6: revert con conflicto responde 409 revert_conflict con el patch y deja el repo intacto", async () => {
    const sha = await aiCommit();
    const current = NoteView.parse(await (await getNote(request("GET", `/api/note?${q}`))).json());
    const edited = current.content.replace("duerme aquí. (revisado por el modelo simulado)", "ronronea.");
    await putNote(request("PUT", `/api/note?${q}`, { content: edited, baseHash: current.hash }));
    await vault.repo.flushUserChanges();

    const response = await postRevert(request("POST", `/api/revert?${q}`, { sha }));
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { code: string }; patch: string };
    expect(body.error.code).toBe("revert_conflict");
    expect(body.patch).toContain("(revisado por el modelo simulado)");
    expect(await readFile(join(vault.dir, NOTE), "utf8")).toBe(edited);
  });

  it("revert de un sha desconocido responde 404", async () => {
    const response = await postRevert(request("POST", `/api/revert?${q}`, { sha: "deadbeef" }));
    expect(response.status).toBe(404);
  });
});
