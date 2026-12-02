import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAnchor } from "../../src/core/anchoring";
import { newCommentId, serializeCommentsFile } from "../../src/core/comments-store";
import { newDrawingId, serializeDrawingsFile } from "../../src/core/drawings-store";
import { loadNoteView, makeReanchorHook } from "../../src/core/note-view";
import { type NotesRepo, RepoError, openNotesRepo } from "../../src/core/notes-repo";
import { NoteView } from "../../src/core/schemas";

const run = promisify(execFile);
const TEXT = "Hola mundo.\n\nEl gato negro duerme aquí.\n";
const NOTE = "n.md";
const META = `${NOTE}.meta`;
const USER = { name: "Fer", email: "fer@example.com" };

let dir: string;
let repo: NotesRepo;

async function put(rel: string, content: string): Promise<void> {
  await mkdir(dirname(join(dir, rel)), { recursive: true });
  await writeFile(join(dir, rel), content);
}

async function status(): Promise<string> {
  return (await run("git", ["status", "--porcelain"], { cwd: dir })).stdout;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-view-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  await repo.createNote(NOTE, TEXT);
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("loadNoteView", () => {
  it("sin meta: settings por defecto y listas vacías", async () => {
    const view = await loadNoteView(repo, NOTE);
    expect(NoteView.parse(view)).toBeTruthy();
    expect(view.settings).toEqual({ version: 1, mode: "comment", instructions: "" });
    expect(view.comments).toEqual([]);
    expect(view.drawings).toEqual([]);
    expect(view.content).toBe(TEXT);
  });

  it("devuelve rangos, re-sanitiza el svg escrito a mano y no modifica nada (AC9 lectura)", async () => {
    const quote = "El gato negro duerme";
    const from = TEXT.indexOf(quote);
    const anchor = createAnchor(TEXT, { from, to: from + quote.length });
    const gone = createAnchor("zzz Un texto que ya no existe zzz", { from: 4, to: 28 });
    const did = newDrawingId();
    await put(
      `${META}/comments.json`,
      serializeCommentsFile({
        version: 1,
        comments: [
          {
            id: newCommentId(),
            anchor,
            author: "ai",
            kind: "question",
            status: "open",
            thread: [{ author: "ai", body: "?", at: "2026-01-01T00:00:00.000Z" }],
            createdAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: newCommentId(),
            anchor: gone,
            author: "ai",
            kind: "question",
            status: "open",
            thread: [{ author: "ai", body: "?", at: "2026-01-01T00:00:00.000Z" }],
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    );
    await put(
      `${META}/drawings.json`,
      serializeDrawingsFile({
        version: 1,
        drawings: [{ id: did, anchor, title: "T", author: "ai", file: `drawings/${did}.svg`, createdAt: "2026-01-01T00:00:00.000Z" }],
      }),
    );
    await put(
      `${META}/drawings/${did}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 100" onload="alert(1)"><script>alert(1)</script><path d="M0 0L10 10" stroke="red"/></svg>`,
    );
    await run("git", ["add", "-A"], { cwd: dir });
    await run("git", ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-m", "meta"], { cwd: dir });

    const view = await loadNoteView(repo, NOTE);
    expect(view.comments[0]?.range).toEqual({ from, to: from + quote.length });
    expect(view.comments[1]?.range).toBeNull();
    expect(view.comments[1]?.status).toBe("orphaned");
    expect(view.drawings).toHaveLength(1);
    expect(view.drawings[0]?.range).toEqual({ from, to: from + quote.length });
    expect(view.drawings[0]?.svg).not.toMatch(/script|onload|alert/);
    expect(view.drawings[0]?.svg).toContain("<path");
    expect(await status()).toBe("");
  });

  it("comments.json inválido lanza invalid_meta", async () => {
    await put(`${META}/comments.json`, "{ roto");
    await expect(loadNoteView(repo, NOTE)).rejects.toMatchObject({ code: "invalid_meta" });
  });

  it("rechaza un file de dibujo que sale de drawings/", async () => {
    const quote = "El gato negro duerme";
    const from = TEXT.indexOf(quote);
    await put(
      `${META}/drawings.json`,
      serializeDrawingsFile({
        version: 1,
        drawings: [
          {
            id: newDrawingId(),
            anchor: createAnchor(TEXT, { from, to: from + quote.length }),
            title: "T",
            author: "ai",
            file: "../../.notes-app/config.json",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    );
    const error = await loadNoteView(repo, NOTE).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(RepoError);
    expect((error as RepoError).code).toBe("invalid_meta");
  });
});

describe("makeReanchorHook", () => {
  it("no devuelve nada si no hay meta o nada cambió, y omite notas borradas", async () => {
    const hook = makeReanchorHook(repo);
    expect(await hook([NOTE, "no-existe.md"])).toEqual([]);
  });
});
