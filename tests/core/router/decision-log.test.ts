import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type NotesRepo, openNotesRepo } from "../../../src/core/notes-repo";
import {
  createDecisionLog,
  DECISIONS_PATH,
  type DecisionLog,
  type DecisionRecord,
  IGNORE_AFTER_MS,
  parseDecisionLog,
  type RouterDecision,
  toDatasetCsv,
} from "../../../src/core/router";

const run = promisify(execFile);
const USER = { name: "Fer", email: "fer@example.com" };
const NOTE = "bio/fotosintesis.md";
const YES: RouterDecision = { intervene: true, how: "cuestionar", confidence: 0.8, route: "auto", reason: "sí" };
const STATE = 'Nota: bio/fotosintesis.md\n\nCambio:\n+Una línea, con "comillas" y coma';

let dir: string;
let repo: NotesRepo;
let clock: number;
let log: DecisionLog;

const rawLines = async () => (await readFile(join(dir, DECISIONS_PATH), "utf8")).split("\n").filter((line) => line !== "");

async function recordWith(commentIds: string[], over: { silent?: boolean; state?: string; how?: RouterDecision["how"] } = {}) {
  return log.record({
    notePath: NOTE,
    state: over.state ?? STATE,
    decision: { ...YES, how: over.how ?? YES.how },
    commentIds,
    silent: over.silent ?? false,
  });
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-decisions-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  clock = Date.parse("2026-12-01T10:00:00.000Z");
  log = createDecisionLog({ repo, author: USER, now: () => clock });
});

afterEach(async () => {
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("registro de decisiones: escritura", () => {
  it("guarda una línea JSON por decisión con el estado exacto y resultado pending", async () => {
    const record = await recordWith(["c_1"]);
    const lines = await rawLines();
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      id: record.id,
      at: "2026-12-01T10:00:00.000Z",
      notePath: NOTE,
      state: STATE,
      decision: { how: "cuestionar", route: "auto" },
      commentIds: ["c_1"],
      outcome: "pending",
    });
  });

  it("una decisión sin comentario queda silent desde el principio", async () => {
    const record = await recordWith([], { silent: true });
    expect(record.outcome).toBe("silent");
    expect(record.outcomeAt).toBe("2026-12-01T10:00:00.000Z");
  });

  it("escrituras simultáneas no se pisan", async () => {
    await Promise.all([1, 2, 3, 4, 5].map((n) => recordWith([`c_${n}`])));
    expect(await rawLines()).toHaveLength(5);
  });

  it("conserva las líneas ilegibles al reescribir", async () => {
    await recordWith(["c_1"]);
    const file = join(dir, DECISIONS_PATH);
    const before = await readFile(file, "utf8");
    await repo.writeUntracked([{ path: DECISIONS_PATH, content: `basura\n${before}` }]);
    await log.mark(NOTE, "c_1", "replied");
    const lines = await rawLines();
    expect(lines[0]).toBe("basura");
    expect(parseDecisionLog(lines.join("\n"))).toHaveLength(1);
  });
});

describe("registro de decisiones: transiciones de resultado", () => {
  it.each(["accepted", "replied", "dismissed"] as const)("pending pasa a %s", async (outcome) => {
    const { id } = await recordWith(["c_1"]);
    clock += 1000;
    expect(await log.mark(NOTE, "c_1", outcome)).toEqual({ changed: true });
    const record = (await log.list()).find((entry) => entry.id === id);
    expect(record).toMatchObject({ outcome, outcomeAt: "2026-12-01T10:00:01.000Z" });
  });

  it("replied todavía puede terminar en accepted o dismissed", async () => {
    await recordWith(["c_1"]);
    await log.mark(NOTE, "c_1", "replied");
    expect(await log.mark(NOTE, "c_1", "accepted")).toEqual({ changed: true });
    expect((await log.list())[0]?.outcome).toBe("accepted");
  });

  it("accepted y dismissed son definitivos", async () => {
    await recordWith(["c_1"]);
    await recordWith(["c_2"]);
    await log.mark(NOTE, "c_1", "accepted");
    await log.mark(NOTE, "c_2", "dismissed");
    expect(await log.mark(NOTE, "c_1", "dismissed")).toEqual({ changed: false });
    expect(await log.mark(NOTE, "c_2", "replied")).toEqual({ changed: false });
    expect((await log.list()).map((entry) => entry.outcome)).toEqual(["accepted", "dismissed"]);
  });

  it("un comentario que no viene de una decisión no tiene registro", async () => {
    await recordWith(["c_1"]);
    expect(await log.mark(NOTE, "c_otro", "dismissed")).toBeNull();
    expect(await log.mark("otra.md", "c_1", "dismissed")).toBeNull();
  });

  it("a los siete días sin nada, pending pasa a ignored", async () => {
    await recordWith(["c_1"]);
    clock += IGNORE_AFTER_MS - 1;
    expect((await log.list())[0]?.outcome).toBe("pending");
    clock += 1;
    const [record] = await log.list();
    expect(record?.outcome).toBe("ignored");
    expect(record?.outcomeAt).toBe(new Date(clock).toISOString());
    expect(parseDecisionLog(await readFile(join(dir, DECISIONS_PATH), "utf8"))[0]?.outcome).toBe("ignored");
  });

  it("el recorte por tiempo no toca replied ni silent", async () => {
    await recordWith(["c_1"]);
    await recordWith([], { silent: true });
    await log.mark(NOTE, "c_1", "replied");
    clock += IGNORE_AFTER_MS * 2;
    expect((await log.list()).map((entry) => entry.outcome)).toEqual(["replied", "silent"]);
  });

  it("una respuesta tardía rescata un ignored", async () => {
    await recordWith(["c_1"]);
    clock += IGNORE_AFTER_MS;
    await log.list();
    expect(await log.mark(NOTE, "c_1", "replied")).toEqual({ changed: true });
    expect((await log.list())[0]?.outcome).toBe("replied");
  });
});

describe("exportación CSV para laya fit", () => {
  const base = (over: Partial<DecisionRecord>): DecisionRecord => ({
    id: "r_1",
    at: "2026-12-01T10:00:00.000Z",
    notePath: NOTE,
    state: "s",
    decision: YES,
    commentIds: [],
    outcome: "accepted",
    ...over,
  });

  it("accepted y replied dan intervenir=1 con el cómo del router; dismissed da 0 y callar", () => {
    const csv = toDatasetCsv([
      base({ state: "a", outcome: "accepted", decision: { ...YES, how: "explicar" } }),
      base({ state: "b", outcome: "replied", decision: { ...YES, how: "sugerir" } }),
      base({ state: "c", outcome: "dismissed" }),
    ]);
    expect(csv).toBe("state,intervenir,como,modelo\na,1,explicar,\nb,1,sugerir,\nc,0,callar,\n");
  });

  it("excluye ignored, pending y silent", () => {
    const csv = toDatasetCsv(["ignored", "pending", "silent"].map((outcome) => base({ outcome: outcome as DecisionRecord["outcome"] })));
    expect(csv).toBe("state,intervenir,como,modelo\n");
  });

  it("cita estados con saltos de línea, comas y comillas (RFC 4180)", () => {
    expect(toDatasetCsv([base({ state: STATE })])).toBe(
      'state,intervenir,como,modelo\n"Nota: bio/fotosintesis.md\n\nCambio:\n+Una línea, con ""comillas"" y coma",1,cuestionar,\n',
    );
  });

  it("el dataset sale del archivo e incluye el recorte por tiempo", async () => {
    await recordWith(["c_1"]);
    await recordWith(["c_2"], { how: "explicar" });
    await log.mark(NOTE, "c_2", "accepted");
    clock += IGNORE_AFTER_MS;
    const csv = await log.dataset();
    expect(csv.split("\n").filter((line) => line.endsWith(",1,explicar,"))).toHaveLength(1);
    expect(csv).not.toContain(",1,cuestionar");
  });
});

describe("el registro nunca entra a un commit", () => {
  it("se agrega al .gitignore antes de escribir y ningún commit lo incluye", async () => {
    await recordWith(["c_1"]);
    await repo.createNote(NOTE, "# Hola\n");
    await repo.saveNote(NOTE, "# Hola\n\ncambio\n", (await repo.readNote(NOTE)).hash);
    await log.mark(NOTE, "c_1", "replied");
    await repo.flushUserChanges();

    expect(await repo.readVaultFile(".gitignore")).toContain(`${DECISIONS_PATH}\n`);
    const tracked = (await run("git", ["ls-files"], { cwd: dir })).stdout.split("\n");
    expect(tracked).not.toContain(DECISIONS_PATH);
    const everCommitted = (await run("git", ["log", "--all", "--name-only", "--format="], { cwd: dir })).stdout;
    expect(everCommitted).not.toContain("decisiones.jsonl");
    const status = (await run("git", ["status", "--porcelain"], { cwd: dir })).stdout;
    expect(status).toBe("");
  });

  it("respeta un .gitignore existente sin duplicar la línea", async () => {
    await repo.commitFiles([{ path: ".gitignore", content: `${DECISIONS_PATH}\n` }], USER, "docs: gitignore");
    await recordWith(["c_1"]);
    await recordWith(["c_2"]);
    expect(((await repo.readVaultFile(".gitignore")) ?? "").split("\n").filter((line) => line === DECISIONS_PATH)).toHaveLength(1);
  });
});
