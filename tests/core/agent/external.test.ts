import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyExternal, createNoteAsAgent, type ExternalOp } from "../../../src/core/agent/external";
import { CommentsFile } from "../../../src/core/schemas";
import { AI_EMAIL, type NotesRepo, RepoError, openNotesRepo, sha256 } from "../../../src/core/notes-repo";

const run = promisify(execFile);
const USER = { name: "Fer", email: "fer@example.com" };
const AGENT = "claude-externo";
const NOTE = "ideas/n.md";
const META = `${NOTE}.meta`;
const TEXT = "# Gatos\n\nEl gato negro duerme aquí.\nLa casa es grande.\n";

let dir: string;
let repo: NotesRepo;

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: dir })).stdout;
}

async function head(): Promise<string> {
  return (await git("rev-parse", "HEAD")).trim();
}

async function onDisk(rel: string): Promise<string> {
  return readFile(join(dir, rel), "utf8");
}

async function setMode(mode: "comment" | "write"): Promise<void> {
  await repo.commitFiles([{ path: `${META}/settings.json`, content: JSON.stringify({ version: 1, mode }) }], USER, "docs: settings");
}

function apply(op: ExternalOp, path = NOTE) {
  return applyExternal({ repo, path, op, agent: AGENT });
}

async function expectNothingWritten(run: () => Promise<unknown>): Promise<void> {
  const before = { head: await head(), note: sha256(await onDisk(NOTE)) };
  await run();
  expect(await head()).toBe(before.head);
  expect(sha256(await onDisk(NOTE))).toBe(before.note);
  expect(await git("status", "--porcelain")).toBe("");
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-external-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600, hasClaude: () => false });
  await repo.createNote(NOTE, TEXT);
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("applyExternal", () => {
  it("X1 (invariante): replace en modo comentar -> tool_not_allowed, el .md idéntico y HEAD sin cambios", async () => {
    await setMode("comment");
    await expectNothingWritten(async () => {
      const result = await apply({ tool: "replace", input: { old_text: "gato negro", new_text: "gato blanco" } });
      expect(result).toMatchObject({ ok: false, code: "tool_not_allowed" });
    });
  });

  it("X1: sin settings.json la nota está en modo comentar y tampoco se edita", async () => {
    await expectNothingWritten(async () => {
      const result = await apply({ tool: "delete", input: { old_text: "La casa es grande.\n" } });
      expect(result).toMatchObject({ ok: false, code: "tool_not_allowed" });
    });
  });

  it("X2: comment con cita válida -> un commit del agente que solo toca comments.json", async () => {
    await setMode("comment");
    const headBefore = await head();
    const result = await apply({ tool: "comment", input: { quote: "gato negro", kind: "question", body: "¿Por qué negro?" } });
    if (!result.ok) throw new Error(`falló: ${result.code}`);

    expect((await git("rev-list", "--count", `${headBefore}..HEAD`)).trim()).toBe("1");
    expect(result.sha).toBe(await head());
    expect((await git("log", "-1", "--format=%an <%ae>|%cn <%ce>")).trim()).toBe(`${AGENT} <${AI_EMAIL}>|${AGENT} <${AI_EMAIL}>`);
    expect((await git("log", "-1", "--format=%s")).trim()).toBe(`maca(${AGENT}): comment en ${NOTE}`);
    expect((await git("show", "--name-only", "--format=", "HEAD")).trim().split("\n")).toEqual([`${META}/comments.json`]);
    expect(await onDisk(NOTE)).toBe(TEXT);

    const { comments } = CommentsFile.parse(JSON.parse(await onDisk(`${META}/comments.json`)));
    expect(comments).toHaveLength(1);
    expect(result.output).toEqual({ id: comments[0]?.id });
    expect(comments[0]).toMatchObject({ author: AGENT, kind: "question", status: "open", anchor: { exact: "gato negro" } });
    expect(comments[0]?.thread.map(({ author, body }) => ({ author, body }))).toEqual([{ author: AGENT, body: "¿Por qué negro?" }]);
  });

  it("X3: replace en modo escribir -> un commit con el cambio; revertirlo deja el texto original", async () => {
    await setMode("write");
    const result = await apply({ tool: "replace", input: { old_text: "gato negro", new_text: "gato blanco" } });
    if (!result.ok) throw new Error(`falló: ${result.code}`);

    expect(await onDisk(NOTE)).toBe(TEXT.replace("gato negro", "gato blanco"));
    expect((await git("log", "-1", "--format=%an|%ae|%s")).trim()).toBe(`${AGENT}|${AI_EMAIL}|maca(${AGENT}): replace en ${NOTE}`);
    expect((await git("show", "--name-only", "--format=", result.sha)).trim().split("\n")).toEqual([NOTE]);

    await repo.revert(result.sha, NOTE);
    expect(await onDisk(NOTE)).toBe(TEXT);
  });

  it("reply_comment responde en el hilo con el agente como autor", async () => {
    const first = await apply({ tool: "comment", input: { quote: "La casa", kind: "explanation", body: "Grande cuánto" } });
    if (!first.ok) throw new Error(`falló: ${first.code}`);
    const { id } = first.output as { id: string };

    const reply = await apply({ tool: "reply_comment", input: { commentId: id, body: "Mucho" } });
    expect(reply).toMatchObject({ ok: true });
    const { comments } = CommentsFile.parse(JSON.parse(await onDisk(`${META}/comments.json`)));
    expect(comments[0]?.thread.map(({ author, body }) => ({ author, body }))).toEqual([
      { author: AGENT, body: "Grande cuánto" },
      { author: AGENT, body: "Mucho" },
    ]);
  });

  it("X4: con un turno que retiene el mutex, espera y se aplica después de su commit", async () => {
    await setMode("write");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let turnSha = "";
    const turn = repo.withLock(async () => {
      await gate;
      const { sha } = await repo.commitFiles([{ path: "otra.md", content: "del turno\n" }], { name: "mock/m", email: AI_EMAIL }, "ai(edit): turno");
      turnSha = sha ?? "";
    });

    let settled = false;
    const pending = apply({ tool: "replace", input: { old_text: "gato negro", new_text: "gato blanco" } }).finally(() => {
      settled = true;
    });
    const headWhileHeld = await head();
    await repo.readNote(NOTE);
    expect(settled).toBe(false);
    expect(await onDisk(NOTE)).toBe(TEXT);
    expect(await head()).toBe(headWhileHeld);

    release();
    await turn;
    const result = await pending;
    if (!result.ok) throw new Error(`falló: ${result.code}`);
    expect((await git("rev-parse", `${result.sha}~1`)).trim()).toBe(turnSha);
    expect(await onDisk(NOTE)).toBe(TEXT.replace("gato negro", "gato blanco"));
    expect(repo.turnInProgress()).toBe(false);
  });

  it("quote_not_found no escribe nada", async () => {
    await setMode("write");
    await expectNothingWritten(async () => {
      const result = await apply({ tool: "replace", input: { old_text: "no está", new_text: "x" } });
      expect(result).toMatchObject({ ok: false, code: "quote_not_found" });
    });
    await expectNothingWritten(async () => {
      const result = await apply({ tool: "comment", input: { quote: "no está", kind: "explanation", body: "x" } });
      expect(result).toMatchObject({ ok: false, code: "quote_not_found" });
    });
  });

  it("comment_not_found no escribe nada", async () => {
    await expectNothingWritten(async () => {
      const result = await apply({ tool: "reply_comment", input: { commentId: "c_01HZZZZZZZZZZZZZZZZZZZZZZZ", body: "hola" } });
      expect(result).toMatchObject({ ok: false, code: "comment_not_found" });
    });
  });

  it("una entrada inválida -> invalid_input, sin escribir", async () => {
    await expectNothingWritten(async () => {
      const op = { tool: "comment", input: { quote: "", kind: "explanation", body: "x" } } as const;
      const result = await apply(op as unknown as ExternalOp);
      expect(result).toMatchObject({ ok: false, code: "invalid_input" });
    });
  });

  it("los cambios sin commit del usuario quedan en un autosave aparte, antes del commit del agente", async () => {
    await repo.saveNote(NOTE, `${TEXT}Nueva línea.\n`, sha256(TEXT));
    const result = await apply({ tool: "comment", input: { quote: "Nueva línea", kind: "explanation", body: "ok" } });
    if (!result.ok) throw new Error(`falló: ${result.code}`);
    expect((await git("log", "-2", "--format=%s")).trim().split("\n")).toEqual([`maca(${AGENT}): comment en ${NOTE}`, "docs: autosave"]);
    expect(await git("status", "--porcelain")).toBe("");
  });

  it("nota inexistente -> note_not_found", async () => {
    await expectNothingWritten(async () => {
      const result = await apply({ tool: "comment", input: { quote: "x", kind: "explanation", body: "x" } }, "no-existe.md");
      expect(result).toMatchObject({ ok: false, code: "note_not_found" });
    });
  });
});

describe("createNoteAsAgent", () => {
  it("crea la nota con un commit del agente que solo toca ese archivo", async () => {
    const { sha } = await createNoteAsAgent(repo, "sub/nueva.md", "# Nueva\n", AGENT);
    expect(sha).toBe(await head());
    expect(await onDisk("sub/nueva.md")).toBe("# Nueva\n");
    expect((await git("log", "-1", "--format=%an <%ae>|%cn <%ce>|%s")).trim()).toBe(
      `${AGENT} <${AI_EMAIL}>|${AGENT} <${AI_EMAIL}>|maca(${AGENT}): crea sub/nueva.md`,
    );
    expect((await git("show", "--name-only", "--format=", "HEAD")).trim().split("\n")).toEqual(["sub/nueva.md"]);
  });

  it("una ruta existente lanza note_exists sin commit", async () => {
    await expectNothingWritten(async () => {
      const error = await createNoteAsAgent(repo, NOTE, "otra cosa", AGENT).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(RepoError);
      expect((error as RepoError).code).toBe("note_exists");
    });
  });
});
