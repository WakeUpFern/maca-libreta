import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAnchor } from "../../src/core/anchoring";
import {
  newCommentId,
  parseCommentsFile,
  reanchorComments,
  serializeCommentsFile,
} from "../../src/core/comments-store";
import { makeReanchorHook } from "../../src/core/note-view";
import { type NotesRepo, RepoError, openNotesRepo } from "../../src/core/notes-repo";
import { Comment } from "../../src/core/schemas";

const run = promisify(execFile);
const PHRASE = "el gato negro duerme";
const NOTE = "gatos.md";
const META = `${NOTE}.meta/comments.json`;

function makeComment(text: string, quote: string, over: Partial<Comment> = {}): Comment {
  const from = text.indexOf(quote);
  return {
    id: newCommentId(),
    anchor: createAnchor(text, { from, to: from + quote.length }),
    author: "ai",
    kind: "question",
    status: "open",
    thread: [{ author: "ai", body: "¿por qué?", at: "2026-01-01T00:00:00.000Z" }],
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

describe("ids y archivo", () => {
  it("newCommentId cumple el esquema y es único", () => {
    const a = newCommentId();
    expect(a).toMatch(/^c_[0-9A-Z]{26}$/);
    expect(newCommentId()).not.toBe(a);
  });

  it("null da un archivo vacío", () => {
    expect(parseCommentsFile(null, META)).toEqual({ version: 1, comments: [] });
  });

  it("serializa con 2 espacios y salto final, y hace round-trip", () => {
    const file = { version: 1 as const, comments: [makeComment(`x ${PHRASE} y`, PHRASE)] };
    const json = serializeCommentsFile(file);
    expect(json.endsWith("}\n")).toBe(true);
    expect(json).toContain('\n  "version": 1');
    expect(parseCommentsFile(json, META)).toEqual(file);
  });

  it("JSON roto o con esquema inválido lanza invalid_meta con la ruta", () => {
    for (const bad of ["{no", '{"version":2,"comments":[]}']) {
      try {
        parseCommentsFile(bad, META);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(RepoError);
        expect((error as RepoError).code).toBe("invalid_meta");
        expect(JSON.stringify((error as RepoError).detail)).toContain(META);
      }
    }
  });
});

describe("reanchorComments", () => {
  const base = `Hoy ${PHRASE} en la ventana de casa.`;

  it("texto sin cambios: no hay cambio", () => {
    const c = makeComment(base, PHRASE);
    const result = reanchorComments(base, [c]);
    expect(result.changed).toBe(false);
    expect(result.ranges.get(c.id)).toEqual({ from: 4, to: 4 + PHRASE.length });
  });

  it("palabra cambiada: actualiza exact y sigue open", () => {
    const c = makeComment(base, PHRASE);
    const next = base.replace("negro", "blanco");
    const result = reanchorComments(next, [c]);
    expect(result.changed).toBe(true);
    expect(result.comments[0]?.status).toBe("open");
    expect(result.comments[0]?.anchor.exact).toBe("el gato blanco duerme");
    expect(next.slice(result.ranges.get(c.id)!.from, result.ranges.get(c.id)!.to)).toBe("el gato blanco duerme");
  });

  it("borrar la frase da orphaned; reescribirla vuelve a open", () => {
    const c = makeComment(base, PHRASE);
    const gone = reanchorComments("Texto totalmente distinto.", [c]);
    expect(gone.changed).toBe(true);
    expect(gone.comments[0]?.status).toBe("orphaned");
    expect(gone.ranges.get(c.id)).toBeNull();
    const back = reanchorComments(base, gone.comments);
    expect(back.comments[0]?.status).toBe("open");
    expect(back.ranges.get(c.id)).not.toBeNull();
  });

  it("los resolved conservan su estado, también huérfanos", () => {
    const c = makeComment(base, PHRASE, { status: "resolved", resolvedAt: "2026-01-02T00:00:00.000Z" });
    const moved = reanchorComments(base.replace("negro", "blanco"), [c]);
    expect(moved.comments[0]?.status).toBe("resolved");
    expect(moved.comments[0]?.anchor.exact).toBe("el gato blanco duerme");
    const gone = reanchorComments("nada que ver", [c]);
    expect(gone.comments[0]?.status).toBe("resolved");
    expect(gone.ranges.get(c.id)).toBeNull();
  });
});

describe("AC4 con el repo", () => {
  let dir: string;
  let repo: NotesRepo;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "maca-comments-"));
    repo = await openNotesRepo({ dir, user: { name: "Fer", email: "fer@example.com" }, autosaveCommitSeconds: 3600 });
    const initial = `Hoy ${PHRASE} en casa.`;
    await repo.createNote(NOTE, initial);
    const file = { version: 1 as const, comments: [makeComment(initial, PHRASE)] };
    await repo.commitFiles(
      [{ path: META, content: serializeCommentsFile(file) }],
      { name: "ai", email: "ai@local" },
      "docs: comenta",
    );
    repo = await reopen();
  });

  afterEach(async () => {
    await repo.close().catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  });

  async function reopen(): Promise<NotesRepo> {
    await repo.close();
    let current: NotesRepo | undefined;
    const hook = async (changed: string[]) => makeReanchorHook(current!)(changed);
    current = await openNotesRepo({
      dir,
      user: { name: "Fer", email: "fer@example.com" },
      autosaveCommitSeconds: 3600,
      beforeUserCommit: hook,
    });
    return current;
  }

  async function edit(text: string): Promise<void> {
    const { hash } = await repo.readNote(NOTE);
    await repo.saveNote(NOTE, text, hash);
    await repo.flushUserChanges();
  }

  async function stored(): Promise<Comment> {
    return parseCommentsFile(await readFile(join(dir, META), "utf8"), META).comments[0]!;
  }

  it("cambia, se borra y se reescribe la frase en commits sucesivos", async () => {
    await edit("Hoy el gato blanco duerme en casa.");
    expect(await stored()).toMatchObject({ status: "open", anchor: { exact: "el gato blanco duerme" } });

    await edit("Hoy en casa.");
    expect((await stored()).status).toBe("orphaned");

    await edit("Hoy el gato blanco duerme en casa.");
    expect(await stored()).toMatchObject({ status: "open", anchor: { exact: "el gato blanco duerme" } });
  });

  it("el cambio de ancla viaja en el mismo commit que la nota", async () => {
    await edit("Hoy el gato blanco duerme en casa.");
    const { stdout } = await run("git", ["show", "--name-only", "--format=", "HEAD"], { cwd: dir });
    expect(stdout.split("\n").filter(Boolean).sort()).toEqual([META, NOTE].sort());
  });

  it("comments.json inválido: el flush falla con invalid_meta y el archivo no se toca", async () => {
    const broken = "{ roto";
    await writeFile(join(dir, META), broken);
    const { hash } = await repo.readNote(NOTE);
    await repo.saveNote(NOTE, "otro texto", hash);
    const error = await repo.flushUserChanges().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect((error as RepoError).code).toBe("invalid_meta");
    expect(await readFile(join(dir, META), "utf8")).toBe(broken);
  });
});
