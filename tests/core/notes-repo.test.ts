import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AI_EMAIL,
  type NotesRepo,
  type Person,
  RepoError,
  openNotesRepo,
  sha256,
} from "../../src/core/notes-repo";

const run = promisify(execFile);
const USER: Person = { name: "Fer", email: "fer@example.com" };
const AI: Person = { name: "ollama/qwen3", email: AI_EMAIL };

let dir: string;
let repo: NotesRepo;

async function git(...args: string[]): Promise<string> {
  const { stdout } = await run("git", args, { cwd: dir });
  return stdout;
}

async function open(
  extra: Partial<Parameters<typeof openNotesRepo>[0]> = {},
): Promise<NotesRepo> {
  return openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600, hasClaude: () => false, ...extra });
}

async function write(rel: string, content: string): Promise<void> {
  await mkdir(dirname(join(dir, rel)), { recursive: true });
  await writeFile(join(dir, rel), content);
}

async function rejectsWith(promise: Promise<unknown>, code: RepoError["code"]): Promise<RepoError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(RepoError);
  expect((error as RepoError).code).toBe(code);
  return error as RepoError;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-repo-"));
  repo = await open();
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("openNotesRepo", () => {
  it("inicializa git, crea config.json y hace commit inicial", async () => {
    expect(existsSync(join(dir, ".git"))).toBe(true);
    const config = JSON.parse(await readFile(join(dir, ".notes-app/config.json"), "utf8"));
    expect(config.user).toEqual(USER);
    expect(config.defaultModel).toEqual({ provider: "ollama", model: "qwen3" });
    expect(await git("rev-list", "--count", "HEAD")).toBe("1\n");
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("no pisa un config.json existente ni duplica el commit inicial al reabrir", async () => {
    await repo.close();
    const before = await readFile(join(dir, ".notes-app/config.json"), "utf8");
    repo = await open({ user: { name: "Otro", email: "otro@example.com" } });
    expect(await readFile(join(dir, ".notes-app/config.json"), "utf8")).toBe(before);
    expect(await git("rev-list", "--count", "HEAD")).toBe("1\n");
  });

  it("no depende del git global: el autor sale de la config del usuario", async () => {
    await repo.createNote("a.md", "hola");
    expect((await git("log", "-1", "--format=%an <%ae>")).trim()).toBe("Fer <fer@example.com>");
  });
});

describe("notas", () => {
  it("AC1: createNote crea el .md y un commit del usuario que solo toca ese archivo", async () => {
    await write("otro.md", "sin commit");
    const { hash, sha } = await repo.createNote("ideas/a.md", "# A\n");
    expect(hash).toBe(sha256("# A\n"));
    expect(await readFile(join(dir, "ideas/a.md"), "utf8")).toBe("# A\n");
    expect((await git("rev-parse", "HEAD")).trim()).toBe(sha);
    expect((await git("log", "-1", "--format=%ae")).trim()).toBe("fer@example.com");
    expect((await git("show", "--name-only", "--format=", "HEAD")).trim()).toBe("ideas/a.md");
    expect(await git("status", "--porcelain")).toBe("?? otro.md\n");
  });

  it("createNote rechaza una ruta existente", async () => {
    await repo.createNote("a.md", "x");
    await rejectsWith(repo.createNote("a.md", "y"), "already_exists");
  });

  it("readNote devuelve contenido exacto y hash; not_found si no existe", async () => {
    const content = "línea\r\ncon CRLF y sin salto final";
    await repo.createNote("a.md", content);
    expect(await repo.readNote("a.md")).toEqual({ content, hash: sha256(content) });
    await rejectsWith(repo.readNote("nada.md"), "not_found");
  });

  it("listNotes ignora .notes-app, .git y carpetas .md.meta", async () => {
    await repo.createNote("a.md", "x");
    await repo.createNote("sub/b.md", "y");
    await write("a.md.meta/comments.json", "{}");
    await write("README.txt", "no es nota");
    const notes = await repo.listNotes();
    expect(notes.map((n) => n.path)).toEqual(["a.md", "sub/b.md"]);
    expect(() => new Date(notes[0]!.updatedAt).toISOString()).not.toThrow();
  });

  it("maneja nombres con acentos y caracteres de glob sin tocar otras notas", async () => {
    await repo.createNote("ñandú [1].md", "x");
    await repo.createNote("ñandú 1.md", "y");
    const { sha } = await repo.commitFiles([{ path: "ñandú [1].md", content: "z" }], AI, "ai(edit): z");
    const diff = await repo.diff(sha!, "ñandú [1].md");
    expect(diff.files).toEqual(["ñandú [1].md"]);
    expect((await repo.history("ñandú [1].md")).map((c) => c.sha)).toContain(sha);
    expect(await repo.history("ñandú 1.md")).toHaveLength(1);
  });

  it("readFile devuelve null si falta y rechaza rutas que escapan del vault", async () => {
    await write("a.md.meta/settings.json", "{}");
    expect(await repo.readFile("a.md.meta/settings.json")).toBe("{}");
    expect(await repo.readFile("a.md.meta/nada.json")).toBeNull();
    await expect(repo.readFile("../fuera.txt")).rejects.toThrow();
    await expect(repo.readFile(".git/config")).rejects.toThrow();
  });
});

describe("saveNote y autosave", () => {
  it("baseHash viejo -> hash_mismatch, sin escribir; con el correcto escribe sin commit", async () => {
    const { hash } = await repo.createNote("a.md", "uno");
    await rejectsWith(repo.saveNote("a.md", "dos", sha256("otro")), "hash_mismatch");
    expect(await readFile(join(dir, "a.md"), "utf8")).toBe("uno");
    const saved = await repo.saveNote("a.md", "dos", hash);
    expect(saved.hash).toBe(sha256("dos"));
    expect(await readFile(join(dir, "a.md"), "utf8")).toBe("dos");
    expect(await git("rev-list", "--count", "HEAD")).toBe("2\n");
  });

  it("saveNote sobre nota inexistente -> not_found", async () => {
    await rejectsWith(repo.saveNote("nada.md", "x", sha256("")), "not_found");
  });

  it("tras autosaveCommitSeconds hay un commit 'docs: autosave'", async () => {
    await repo.close();
    repo = await open({ autosaveCommitSeconds: 1 });
    const { hash } = await repo.createNote("a.md", "uno");
    await repo.saveNote("a.md", "dos", hash);
    expect(await git("rev-list", "--count", "HEAD")).toBe("2\n");
    const deadline = Date.now() + 5000;
    while ((await git("rev-list", "--count", "HEAD")) === "2\n" && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: autosave");
    expect((await git("log", "-1", "--format=%ae")).trim()).toBe("fer@example.com");
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("close() vacía el autosave pendiente", async () => {
    const { hash } = await repo.createNote("a.md", "uno");
    await repo.saveNote("a.md", "dos", hash);
    await repo.close();
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: autosave");
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("flushUserChanges llama a beforeUserCommit e incluye los archivos extra; no-op sin cambios", async () => {
    await repo.close();
    const seen: string[][] = [];
    repo = await open({
      beforeUserCommit: async (changed) => {
        seen.push(changed);
        return [{ path: "a.md.meta/comments.json", content: '{"version":1}' }];
      },
    });
    const { hash } = await repo.createNote("a.md", "uno");
    expect(await repo.flushUserChanges()).toEqual({ sha: null });
    expect(seen).toEqual([]);
    await repo.saveNote("a.md", "dos", hash);
    const { sha } = await repo.flushUserChanges();
    expect(sha).toMatch(/^[0-9a-f]{40}$/);
    expect(seen).toEqual([["a.md"]]);
    expect((await git("show", "--name-only", "--format=", "HEAD")).split("\n").sort()).toEqual([
      "",
      "a.md",
      "a.md.meta/comments.json",
    ]);
  });
});

describe("onUserIdle", () => {
  type Seen = { notePath: string; diff: string };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(check: () => boolean): Promise<void> {
    const deadline = Date.now() + 5000;
    while (!check() && Date.now() < deadline) await sleep(20);
  }

  it("avisa tras el silencio, escribir antes lo pospone, el diff es contra lo visto y el autosave va aparte", async () => {
    await repo.close();
    repo = await open({ autosaveCommitSeconds: 2, idleSeconds: 0.4 });
    const { hash } = await repo.createNote("n.md", "uno\n");
    const seen: Seen[] = [];
    repo.onUserIdle((idle) => seen.push(idle));
    const first = await repo.saveNote("n.md", "uno\ndos\n", hash);

    await sleep(250);
    const second = await repo.saveNote("n.md", "uno\ndos\ntres\n", first.hash);
    await sleep(250);
    expect(seen).toEqual([]);
    await waitFor(() => seen.length > 0);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.notePath).toBe("n.md");
    expect(seen[0]?.diff).toContain("+dos");
    expect(seen[0]?.diff).toContain("+tres");
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: crea n.md");

    await repo.saveNote("n.md", "uno\ndos\ntres\ncuatro\n", second.hash);
    await waitFor(() => seen.length > 1);
    expect(seen[1]?.diff).toContain("+cuatro");
    expect(seen[1]?.diff).not.toContain("+tres");
  });

  it("la baja deja de avisar", async () => {
    await repo.close();
    repo = await open({ idleSeconds: 0.1 });
    const { hash } = await repo.createNote("n.md", "uno\n");
    const seen: Seen[] = [];
    const off = repo.onUserIdle((idle) => seen.push(idle));
    off();
    await repo.saveNote("n.md", "uno\ndos\n", hash);
    await sleep(400);
    expect(seen).toEqual([]);
  });
});

describe("onUserCommit", () => {
  type Seen = { notePath: string; sha: string; diff: string };

  async function waitFor(check: () => boolean): Promise<void> {
    const deadline = Date.now() + 5000;
    while (!check() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  }

  it("el commit del temporizador avisa una vez por nota con el diff del .md, sin .meta/ ni otros archivos", async () => {
    await repo.close();
    repo = await open({ autosaveCommitSeconds: 0.05 });
    const a = await repo.createNote("a.md", "uno\n");
    const b = await repo.createNote("sub/b.md", "bee\n");
    const seen: Seen[] = [];
    repo.onUserCommit((commit) => seen.push(commit));
    await write("a.md.meta/comments.json", '{"version":1,"comments":[]}');
    await write("suelto.txt", "x");
    await repo.saveNote("sub/b.md", "bee\nzeta\n", b.hash);
    await repo.saveNote("a.md", "uno\ndos\n", a.hash);
    await waitFor(() => seen.length >= 2);

    const head = (await git("rev-parse", "HEAD")).trim();
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: autosave");
    expect(seen.map((s) => s.notePath).sort()).toEqual(["a.md", "sub/b.md"]);
    for (const commit of seen) expect(commit.sha).toBe(head);
    const diffA = seen.find((s) => s.notePath === "a.md")!.diff;
    expect(diffA).toContain("+dos");
    expect(diffA).not.toContain("comments.json");
    expect(diffA).not.toContain("suelto.txt");
    expect(diffA).not.toContain("zeta");
  });

  it("flushUserChanges directo (turno, revert) no avisa, y la baja deja de avisar", async () => {
    await repo.close();
    repo = await open({ autosaveCommitSeconds: 0.05 });
    const { hash } = await repo.createNote("a.md", "uno\n");
    const seen: Seen[] = [];
    const unsubscribe = repo.onUserCommit((commit) => seen.push(commit));
    const saved = await repo.saveNote("a.md", "uno\ndos\n", hash);
    expect((await repo.flushUserChanges()).sha).not.toBeNull();
    unsubscribe();
    const before = await git("rev-parse", "HEAD");
    await repo.saveNote("a.md", "uno\ndos\ntres\n", saved.hash);
    let after = before;
    const deadline = Date.now() + 5000;
    while (after === before && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 20));
      after = await git("rev-parse", "HEAD");
    }
    await new Promise((r) => setTimeout(r, 50));
    expect(after).not.toBe(before);
    expect(seen).toEqual([]);
  });

  it("un oyente que lanza no tumba el autosave ni a los demás oyentes", async () => {
    await repo.close();
    repo = await open({ autosaveCommitSeconds: 0.05 });
    const { hash } = await repo.createNote("a.md", "uno\n");
    const seen: Seen[] = [];
    repo.onUserCommit(() => {
      throw new Error("boom");
    });
    repo.onUserCommit((commit) => seen.push(commit));
    await repo.saveNote("a.md", "uno\ndos\n", hash);
    await waitFor(() => seen.length > 0);
    expect(seen).toHaveLength(1);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: autosave");
    expect(await git("status", "--porcelain")).toBe("");
  });
});

describe("renameNote y deleteNote", () => {
  it("renameNote mueve .md y .meta/ en el mismo commit", async () => {
    await repo.createNote("a.md", "x");
    await write("a.md.meta/settings.json", "{}");
    await repo.flushUserChanges();
    const { sha } = await repo.renameNote("a.md", "sub/b.md");
    expect(existsSync(join(dir, "a.md"))).toBe(false);
    expect(existsSync(join(dir, "a.md.meta"))).toBe(false);
    expect(await readFile(join(dir, "sub/b.md"), "utf8")).toBe("x");
    expect(await readFile(join(dir, "sub/b.md.meta/settings.json"), "utf8")).toBe("{}");
    expect((await git("rev-parse", "HEAD")).trim()).toBe(sha);
    expect(await git("status", "--porcelain")).toBe("");
    const files = (await git("show", "--name-only", "--no-renames", "--format=", "HEAD")).trim().split("\n").sort();
    expect(files).toEqual(["a.md", "a.md.meta/settings.json", "sub/b.md", "sub/b.md.meta/settings.json"]);
    expect((await git("log", "-1", "--format=%s")).trim()).toMatch(/^docs: /);
  });

  it("renameNote valida origen y destino", async () => {
    await repo.createNote("a.md", "x");
    await repo.createNote("b.md", "y");
    await rejectsWith(repo.renameNote("nada.md", "c.md"), "not_found");
    await rejectsWith(repo.renameNote("a.md", "b.md"), "already_exists");
  });

  it("deleteNote borra .md y .meta/ en el mismo commit", async () => {
    await repo.createNote("a.md", "x");
    await write("a.md.meta/comments.json", "{}");
    await repo.flushUserChanges();
    await repo.deleteNote("a.md");
    expect(existsSync(join(dir, "a.md"))).toBe(false);
    expect(existsSync(join(dir, "a.md.meta"))).toBe(false);
    expect(await git("status", "--porcelain")).toBe("");
    const files = (await git("show", "--name-only", "--format=", "HEAD")).trim().split("\n").sort();
    expect(files).toEqual(["a.md", "a.md.meta/comments.json"]);
    await rejectsWith(repo.deleteNote("a.md"), "not_found");
  });

  it("rename y delete respetan el mutex del turno", async () => {
    await repo.createNote("a.md", "x");
    await repo.withLock(async () => {
      await rejectsWith(repo.renameNote("a.md", "b.md"), "turn_in_progress");
      await rejectsWith(repo.deleteNote("a.md"), "turn_in_progress");
    });
  });
});

describe("commitFiles", () => {
  it("commit de IA: autor y committer ai@local, solo las rutas dadas", async () => {
    await repo.createNote("a.md", "x");
    await write("sucio.md", "cambio ajeno");
    const result = await repo.commitFiles(
      [{ path: "a.md.meta/comments.json", content: "{}" }],
      AI,
      "ai(comment): 1 comentario",
    );
    expect(result.sha).toMatch(/^[0-9a-f]{40}$/);
    expect((await git("log", "-1", "--format=%ae")).trim()).toBe("ai@local");
    expect((await git("log", "-1", "--format=%ce")).trim()).toBe("ai@local");
    expect((await git("log", "-1", "--format=%an")).trim()).toBe("ollama/qwen3");
    expect((await git("show", "--stat", "--name-only", "--format=", "HEAD")).trim()).toBe(
      "a.md.meta/comments.json",
    );
    expect(await git("status", "--porcelain")).toBe("?? sucio.md\n");
  });

  it("content null borra el archivo; sin cambios devuelve sha null", async () => {
    await repo.commitFiles([{ path: "x.md.meta/s.json", content: "1" }], AI, "ai(comment): a");
    const del = await repo.commitFiles([{ path: "x.md.meta/s.json", content: null }], AI, "ai(comment): b");
    expect(del.sha).not.toBeNull();
    expect(existsSync(join(dir, "x.md.meta/s.json"))).toBe(false);
    const none = await repo.commitFiles([{ path: "x.md.meta/s.json", content: null }], AI, "ai(comment): c");
    expect(none.sha).toBeNull();
    const same = await repo.commitFiles([{ path: "y.md", content: "z" }], AI, "ai(edit): d");
    const again = await repo.commitFiles([{ path: "y.md", content: "z" }], AI, "ai(edit): e");
    expect(same.sha).not.toBeNull();
    expect(again.sha).toBeNull();
  });

  it("rechaza rutas fuera del vault o dentro de .git", async () => {
    await expect(repo.commitFiles([{ path: "../x", content: "1" }], AI, "m")).rejects.toThrow();
    await expect(repo.commitFiles([{ path: ".git/hooks/x", content: "1" }], AI, "m")).rejects.toThrow();
  });

  it("repo_busy si hay un revert a medias", async () => {
    await repo.createNote("a.md", "x");
    await write(".git/REVERT_HEAD", await git("rev-parse", "HEAD"));
    await rejectsWith(repo.saveNote("a.md", "y", sha256("x")), "repo_busy");
    await rejectsWith(repo.createNote("b.md", "y"), "repo_busy");
    await rejectsWith(repo.commitFiles([{ path: "c.md", content: "1" }], AI, "m"), "repo_busy");
    await rejectsWith(repo.flushUserChanges(), "repo_busy");
    await rm(join(dir, ".git/REVERT_HEAD"));
  });
});

describe("history y diff", () => {
  it("history lista commits de la nota y su .meta con isAi y revertible", async () => {
    await repo.createNote("a.md", "uno\n");
    await repo.createNote("b.md", "otra");
    await repo.commitFiles([{ path: "a.md", content: "dos\n" }], AI, "ai(edit): cambio");
    await repo.commitFiles([{ path: "a.md.meta/comments.json", content: "{}" }], AI, "ai(comment): c");
    const history = await repo.history("a.md");
    expect(history.map((c) => c.message.split("\n")[0])).toEqual([
      "ai(comment): c",
      "ai(edit): cambio",
      "docs: crea a.md",
    ]);
    expect(history.map((c) => [c.isAi, c.revertible])).toEqual([
      [true, true],
      [true, true],
      [false, false],
    ]);
    expect(history[0]!.author).toEqual({ name: "ollama/qwen3", email: "ai@local" });
    expect(new Date(history[0]!.at).toISOString()).toBe(history[0]!.at);
    expect(await repo.history("a.md", 1)).toHaveLength(1);
  });

  it("history y diff incluyen los commits maca: memoria de la carpeta de la nota y no los de otras carpetas", async () => {
    await repo.createNote("a/x.md", "uno\n");
    await repo.createNote("b/y.md", "uno\n");
    const { sha } = await repo.commitFiles([{ path: "a/.maca/memoria.md", content: "- recuerdo\n" }], AI, "maca: memoria");
    await repo.commitFiles([{ path: "b/.maca/memoria.md", content: "- otro\n" }], AI, "maca: memoria");
    const history = await repo.history("a/x.md");
    expect(history.map((c) => c.message.split("\n")[0])).toEqual(["maca: memoria", "docs: crea a/x.md"]);
    expect(history[0]).toMatchObject({ sha, isAi: true, revertible: true });
    const diff = await repo.diff(sha!, "a/x.md");
    expect(diff.files).toEqual(["a/.maca/memoria.md"]);
    expect(diff.patch).toContain("+- recuerdo");
    await repo.revert(sha!, "a/x.md");
    expect(await repo.readVaultFile("a/.maca/memoria.md")).toBeNull();
  });

  it("diff devuelve el patch del commit para la nota; not_found si el sha no existe", async () => {
    await repo.createNote("a.md", "uno\n");
    const { sha } = await repo.commitFiles([{ path: "a.md", content: "dos\n" }], AI, "ai(edit): x");
    const diff = await repo.diff(sha!, "a.md");
    expect(diff.sha).toBe(sha);
    expect(diff.files).toEqual(["a.md"]);
    expect(diff.patch).toContain("-uno");
    expect(diff.patch).toContain("+dos");
    await rejectsWith(repo.diff("0".repeat(40), "a.md"), "not_found");
    await rejectsWith(repo.diff("--output=/tmp/x", "a.md"), "not_found");
  });
});

describe("revert", () => {
  const original = ["Párrafo A original.", "", "x1", "x2", "x3", "x4", "", "Párrafo C original.", ""].join("\n");

  async function aiEditsA(): Promise<string> {
    await repo.createNote("a.md", original);
    const { sha } = await repo.commitFiles(
      [{ path: "a.md", content: original.replace("Párrafo A original.", "Párrafo A de la IA.") }],
      AI,
      "ai(edit): reescribe A",
    );
    return sha!;
  }

  it("AC6: revierte el commit de IA y conserva el cambio del usuario en otro párrafo", async () => {
    const aiSha = await aiEditsA();
    const current = await repo.readNote("a.md");
    await repo.saveNote(
      "a.md",
      current.content.replace("Párrafo C original.", "Párrafo C del usuario."),
      current.hash,
    );
    await repo.flushUserChanges();

    const { sha } = await repo.revert(aiSha, "a.md");

    const after = await readFile(join(dir, "a.md"), "utf8");
    expect(after).toContain("Párrafo A original.");
    expect(after).toContain("Párrafo C del usuario.");
    expect(after).not.toContain("de la IA");
    expect((await git("rev-parse", "HEAD")).trim()).toBe(sha);
    expect((await git("log", "-1", "--format=%ae")).trim()).toBe("fer@example.com");
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("revert: ai(edit): reescribe A");
    expect(await git("status", "--porcelain")).toBe("");
    expect(existsSync(join(dir, ".git/REVERT_HEAD"))).toBe(false);
  });

  it("vacía los cambios pendientes del usuario antes de revertir", async () => {
    const aiSha = await aiEditsA();
    const current = await repo.readNote("a.md");
    await repo.saveNote(
      "a.md",
      current.content.replace("Párrafo C original.", "Párrafo C del usuario."),
      current.hash,
    );
    await repo.revert(aiSha, "a.md");
    expect((await git("log", "-2", "--format=%s")).split("\n")[1]).toBe("docs: autosave");
    expect(await readFile(join(dir, "a.md"), "utf8")).toContain("Párrafo C del usuario.");
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("incluye en el mismo commit lo que devuelva beforeCommit", async () => {
    const aiSha = await aiEditsA();
    await repo.revert(aiSha, "a.md", async (paths) => {
      expect(paths).toEqual(["a.md"]);
      return [{ path: "a.md.meta/comments.json", content: "{}" }];
    });
    expect((await git("show", "--name-only", "--format=", "HEAD")).split("\n").sort()).toEqual([
      "",
      "a.md",
      "a.md.meta/comments.json",
    ]);
  });

  it("conflicto (el usuario cambió la misma línea) -> revert_conflict, sin REVERT_HEAD y árbol limpio", async () => {
    const aiSha = await aiEditsA();
    const current = await repo.readNote("a.md");
    const userText = current.content.replace("Párrafo A de la IA.", "Párrafo A del usuario.");
    await repo.saveNote("a.md", userText, current.hash);

    const error = await rejectsWith(repo.revert(aiSha, "a.md"), "revert_conflict");
    expect(String(error.detail)).toContain("Párrafo A de la IA.");
    expect(existsSync(join(dir, ".git/REVERT_HEAD"))).toBe(false);
    expect(await git("status", "--porcelain")).toBe("");
    expect(await readFile(join(dir, "a.md"), "utf8")).toBe(userText);
    await repo.createNote("b.md", "sigue funcionando");
  });

  it("no revierte commits del usuario ni de otras notas", async () => {
    const { sha } = await repo.createNote("a.md", "x");
    await rejectsWith(repo.revert(sha, "a.md"), "not_found");
    await repo.createNote("b.md", "y");
    const ai = await repo.commitFiles([{ path: "b.md", content: "z" }], AI, "ai(edit): b");
    await rejectsWith(repo.revert(ai.sha!, "a.md"), "not_found");
  });
});

describe("withLock", () => {
  it("el segundo uso concurrente lanza turn_in_progress y el lock se libera siempre", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    expect(repo.turnInProgress()).toBe(false);
    const first = repo.withLock(() => gate.then(() => "uno"));
    expect(repo.turnInProgress()).toBe(true);
    await rejectsWith(
      repo.withLock(async () => "dos"),
      "turn_in_progress",
    );
    release();
    expect(await first).toBe("uno");
    expect(repo.turnInProgress()).toBe(false);
    await expect(
      repo.withLock(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await repo.withLock(async () => "tres")).toBe("tres");
  });
});

describe("withLock con wait", () => {
  it("espera a que se libere el mutex, en orden y de uno en uno", async () => {
    repo = await open();
    let release!: () => void;
    const order: string[] = [];
    let active = 0;
    const holder = (name: string, gate?: Promise<void>) => async () => {
      active++;
      expect(active).toBe(1);
      await gate;
      await repo.readVaultFile(".notes-app/config.json");
      order.push(name);
      active--;
    };
    const first = repo.withLock(holder("uno", new Promise<void>((r) => (release = r))));
    const second = repo.withLock(holder("dos"), { wait: true });
    const third = repo.withLock(holder("tres"), { wait: true });
    await repo.readVaultFile(".notes-app/config.json");
    expect(order).toEqual([]);
    release();
    await Promise.all([first, second, third]);
    expect(order).toEqual(["uno", "dos", "tres"]);
    expect(repo.turnInProgress()).toBe(false);
  });

  it("el que espera sigue aunque el turno que tenía el mutex falle", async () => {
    repo = await open();
    let fail!: (error: Error) => void;
    const first = repo.withLock(() => new Promise<void>((_, reject) => (fail = reject)));
    const second = repo.withLock(async () => "dos", { wait: true });
    fail(new Error("boom"));
    await expect(first).rejects.toThrow("boom");
    expect(await second).toBe("dos");
  });
});

describe("readVaultFile", () => {
  it("lee archivos ocultos del vault, null si no existe, y rechaza escapes", async () => {
    repo = await open();
    await write(".maca/memoria.md", "memo");
    expect(await repo.readVaultFile(".maca/memoria.md")).toBe("memo");
    expect(await repo.readVaultFile(".notes-app/persona.md")).toBeNull();
    await expect(repo.readVaultFile("../fuera")).rejects.toThrow();
    const outside = await mkdtemp(join(tmpdir(), "maca-fuera-"));
    try {
      await writeFile(join(outside, "x.md"), "secreto");
      await symlink(join(outside, "x.md"), join(dir, "enlace.md"));
      await symlink(outside, join(dir, "carpeta-enlace"));
      await expect(repo.readVaultFile("enlace.md")).rejects.toThrow();
      await expect(repo.readVaultFile("carpeta-enlace/x.md")).rejects.toThrow();
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

describe("openNotesRepo y el proveedor claude por defecto (S27)", () => {
  async function freshVault(): Promise<string> {
    return mkdtemp(join(tmpdir(), "maca-vault-"));
  }

  it("sin config.json y con claude en el PATH crea el proveedor claude-code con Sonnet", async () => {
    const vault = await freshVault();
    try {
      const opened = await openNotesRepo({ dir: vault, user: USER, autosaveCommitSeconds: 3600, hasClaude: () => true });
      await opened.close();
      const config = JSON.parse(await readFile(join(vault, ".notes-app/config.json"), "utf8"));
      expect(config.providers[0]).toMatchObject({ id: "claude", kind: "claude-code" });
      expect(config.providers[1]).toMatchObject({ id: "ollama", kind: "ollama" });
      expect(config.defaultModel).toEqual({ provider: "claude", model: "claude-sonnet-5-5" });
    } finally {
      await rm(vault, { recursive: true, force: true });
    }
  });

  it("sin config.json y sin claude en el PATH deja solo ollama, como hoy", async () => {
    const vault = await freshVault();
    try {
      const opened = await openNotesRepo({ dir: vault, user: USER, autosaveCommitSeconds: 3600, hasClaude: () => false });
      await opened.close();
      const config = JSON.parse(await readFile(join(vault, ".notes-app/config.json"), "utf8"));
      expect(config.providers).toEqual([{ id: "ollama", kind: "ollama", baseURL: "http://127.0.0.1:11434/v1" }]);
      expect(config.defaultModel).toEqual({ provider: "ollama", model: "qwen3" });
    } finally {
      await rm(vault, { recursive: true, force: true });
    }
  });

  it("un config.json existente con solo ollama se lee igual y no consulta hasClaude", async () => {
    const vault = await freshVault();
    try {
      const first = await openNotesRepo({ dir: vault, user: USER, autosaveCommitSeconds: 3600, hasClaude: () => false });
      await first.close();
      const before = await readFile(join(vault, ".notes-app/config.json"), "utf8");
      let asked = false;
      const reopened = await openNotesRepo({
        dir: vault,
        user: USER,
        autosaveCommitSeconds: 3600,
        hasClaude: () => {
          asked = true;
          return true;
        },
      });
      await reopened.close();
      expect(asked).toBe(false);
      expect(await readFile(join(vault, ".notes-app/config.json"), "utf8")).toBe(before);
    } finally {
      await rm(vault, { recursive: true, force: true });
    }
  });
});
