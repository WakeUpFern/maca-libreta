import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getBuddyEvents } from "../../src/app/api/buddy/events/route";
import { type BuddyEvent, BuddyEventSchema } from "../../src/core/agent/events";
import { log as defaultLog } from "../../src/core/log";
import { makeReanchorHook } from "../../src/core/note-view";
import { type NotesRepo, openNotesRepo, type UserCommit } from "../../src/core/notes-repo";
import { buildState, createDecisionLog, type DecisionLog, type DecisionRouter, type RouterDecision, type RouterInput } from "../../src/core/router";
import { AppConfig } from "../../src/core/schemas";
import { buddyEventsResponse, buddyHub, type BuddyTrigger, type CreatedComment, startBuddy, type ThinkRequest } from "../../src/server/buddy";
import { type AppContext, setContext } from "../../src/server/context";
import { runProactiveThink } from "../../src/server/turns";
import { CONFIG, engineOf, request, scripted, USER } from "../api/helpers";

const run = promisify(execFile);
const NOTE = "bio/fotosintesis.md";
const LINE = "La fotosíntesis convierte la luz en azúcar dentro de los cloroplastos.";
const TEXT = `# Fotosíntesis\n\n${LINE}\nfin\n`;
const DIFF = [
  `diff --git a/${NOTE} b/${NOTE}`,
  `--- a/${NOTE}`,
  `+++ b/${NOTE}`,
  "@@ -1,3 +1,4 @@",
  " # Fotosíntesis",
  " ",
  `+${LINE}`,
  " fin",
  "",
].join("\n");
const YES: RouterDecision = { intervene: true, how: "cuestionar", confidence: 0.8, route: "auto", reason: "falso: sí" };
const NO: RouterDecision = { intervene: false, how: "callar", confidence: 0.2, route: "auto", reason: "falso: callar" };

let dir: string;
let repo: NotesRepo;
let stopBuddy: () => void = () => undefined;

async function git(...args: string[]): Promise<string> {
  return (await run("git", args, { cwd: dir })).stdout;
}

function fakeRouter(answer: (input: RouterInput) => Promise<RouterDecision>) {
  const calls: RouterInput[] = [];
  const router: DecisionRouter = {
    name: "falso",
    decide: (input) => {
      calls.push(input);
      return answer(input);
    },
  };
  return { router, calls };
}

function setup(opts: {
  router: DecisionRouter | null;
  decisions?: DecisionLog;
  created?: CreatedComment[];
}) {
  const decisions: BuddyEvent[] = [];
  const thinks: ThinkRequest[] = [];
  const silences: string[] = [];
  const log = { ...defaultLog, info: (message: string) => void (message === "buddy calla" && silences.push(message)) } as typeof defaultLog;
  let clock = 1_000_000;
  const buddy = startBuddy({
    repo,
    router: () => opts.router,
    runThink: async (req) => {
      thinks.push(req);
      return opts.created;
    },
    decisions: opts.decisions,
    publish: (_path, event) => decisions.push(event),
    now: () => clock,
    log,
  });
  stopBuddy = buddy.stop;
  return {
    buddy,
    decisions,
    thinks,
    silences,
    advance(minutes: number) {
      clock += minutes * 60_000;
    },
  };
}

const trigger = (over: Partial<BuddyTrigger> = {}): BuddyTrigger => ({ notePath: NOTE, sha: "abc1234", diff: DIFF, ...over });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "maca-buddy-"));
  repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
  await repo.createNote(NOTE, TEXT);
});

afterEach(async () => {
  stopBuddy();
  setContext(null);
  await repo.close().catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
});

describe("startBuddy: reglas en orden", () => {
  it("sin router, un cambio de 40 caracteres o más corre think sin hint y no registra decisión", async () => {
    const decisions = createDecisionLog({ repo, author: USER });
    const t = setup({ router: null, decisions });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.thinks).toHaveLength(1));
    const from = TEXT.indexOf(LINE);
    expect(t.thinks[0]).toEqual({ action: "think", path: NOTE, selection: { text: LINE, range: { from, to: from + LINE.length } } });
    expect(t.decisions).toEqual([]);
    expect(await decisions.list()).toEqual([]);
  });

  it("sin router, un cambio menor no corre think y un segundo cambio en la nota antes de 10 minutos tampoco", async () => {
    const t = setup({ router: null });
    const small = ["@@ -1,1 +1,1 @@", "-hola mundo", "+hola mundo!!", ""].join("\n");
    t.buddy.onUserCommit(trigger({ diff: small }));
    await vi.waitFor(() => expect(t.silences).toHaveLength(1));
    expect(t.thinks).toEqual([]);

    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.thinks).toHaveLength(1));
    t.advance(9);
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.silences).toHaveLength(2));
    expect(t.thinks).toHaveLength(1);
    t.advance(2);
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.thinks).toHaveLength(2));
    expect(t.decisions).toEqual([]);
  });

  it("la config del router se resuelve en cada aviso", async () => {
    const { router, calls } = fakeRouter(async () => NO);
    let current: DecisionRouter | null = null;
    const t = setup({ router: null });
    stopBuddy();
    const thinks: ThinkRequest[] = [];
    const buddy = startBuddy({
      repo,
      router: () => current,
      runThink: async (req) => void thinks.push(req),
      publish: () => undefined,
    });
    stopBuddy = buddy.stop;
    buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(thinks).toHaveLength(1));
    current = router;
    buddy.onUserCommit(trigger({ notePath: "otra.md", diff: DIFF.replaceAll(NOTE, "otra.md") }));
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(thinks).toHaveLength(1);
    t.buddy.stop();
  });

  it("con un turno en curso calla sin preguntar al router", async () => {
    const { router, calls } = fakeRouter(async () => YES);
    const t = setup({ router });
    let release!: () => void;
    const held = repo.withLock(() => new Promise<void>((r) => (release = r)));
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.decisions).toHaveLength(1));
    release();
    await held;
    expect(t.decisions[0]).toMatchObject({ intervene: false, reason: "hay un turno en curso" });
    expect(calls).toEqual([]);
    expect(t.thinks).toEqual([]);
  });

  it("un diff de menos de 40 caracteres cambiados no llega al router", async () => {
    const { router, calls } = fakeRouter(async () => YES);
    const t = setup({ router });
    const small = ["@@ -1,1 +1,1 @@", "-hola mundo", "+hola mundo!!", ""].join("\n");
    t.buddy.onUserCommit(trigger({ diff: small }));
    await vi.waitFor(() => expect(t.decisions).toHaveLength(1));
    expect(t.decisions[0]).toMatchObject({ intervene: false, reason: "cambio pequeño (22 caracteres)" });
    expect(calls).toEqual([]);
  });

  it("con el router en no, publica su razón y no corre think", async () => {
    const { router, calls } = fakeRouter(async () => NO);
    const t = setup({ router });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.decisions).toHaveLength(1));
    expect(t.decisions[0]).toMatchObject({ intervene: false, how: "callar", confidence: 0.2, reason: "falso: callar" });
    expect(calls).toHaveLength(1);
    expect(t.thinks).toEqual([]);
  });

  it("con el router en sí, corre think con el hint y la selección del cambio más grande; el router ve diff, persona y memoria", async () => {
    await repo.commitFiles(
      [
        { path: ".notes-app/persona.md", content: "Estudio biología." },
        { path: "bio/.maca/memoria.md", content: "- Le cuesta la química." },
      ],
      USER,
      "docs: contexto",
    );
    const { router, calls } = fakeRouter(async () => YES);
    const t = setup({ router });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.thinks).toHaveLength(1));
    const from = TEXT.indexOf(LINE);
    expect(t.thinks[0]).toEqual({
      action: "think",
      path: NOTE,
      hint: "cuestionar",
      selection: { text: LINE, range: { from, to: from + LINE.length } },
    });
    expect(calls[0]).toEqual({ diff: DIFF, persona: "Estudio biología.", memoria: "- Le cuesta la química.", notePath: NOTE });
    expect(t.decisions[0]).toEqual({
      type: "buddy.decision",
      notePath: NOTE,
      intervene: true,
      how: "cuestionar",
      confidence: 0.8,
      reason: "falso: sí",
    });
  });

  it("si el cambio ya no está en la nota, think va sin selección (nota completa)", async () => {
    const { router } = fakeRouter(async () => YES);
    const t = setup({ router });
    const gone = DIFF.replace(LINE, "Una frase que la persona ya borró de la nota hace un momento.");
    t.buddy.onUserCommit(trigger({ diff: gone }));
    await vi.waitFor(() => expect(t.thinks).toHaveLength(1));
    expect(t.thinks[0]).toEqual({ action: "think", path: NOTE, hint: "cuestionar" });
  });

  it("enfriamiento por nota: otra intervención en la misma nota espera 10 minutos; otra nota no", async () => {
    await repo.createNote("otra.md", TEXT);
    const { router, calls } = fakeRouter(async () => YES);
    const t = setup({ router });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.thinks).toHaveLength(1));

    t.advance(9);
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.decisions).toHaveLength(2));
    expect(t.decisions[1]).toMatchObject({ intervene: false, reason: "enfriamiento de 10 min" });
    expect(calls).toHaveLength(1);

    t.buddy.onUserCommit(trigger({ notePath: "otra.md", diff: DIFF.replaceAll(NOTE, "otra.md") }));
    await vi.waitFor(() => expect(t.thinks).toHaveLength(2));
    expect(t.thinks[1]?.path).toBe("otra.md");

    t.advance(2);
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(() => expect(t.thinks).toHaveLength(3));
    expect(t.thinks[2]?.path).toBe(NOTE);
  });

  it("dos avisos simultáneos de la misma nota intervienen una sola vez", async () => {
    let answer!: () => void;
    const gate = new Promise<void>((r) => (answer = r));
    const { router } = fakeRouter(async () => {
      await gate;
      return YES;
    });
    const t = setup({ router });
    t.buddy.onUserCommit(trigger());
    t.buddy.onUserCommit(trigger());
    answer();
    await vi.waitFor(() => expect(t.decisions).toHaveLength(2));
    expect(t.thinks).toHaveLength(1);
    expect(t.decisions.filter((d) => d.type === "buddy.decision" && d.intervene)).toHaveLength(1);
  });

  it("un router que lanza calla con su error y no tumba el autosave real", async () => {
    await repo.close();
    repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 0.05 });
    const { router } = fakeRouter(async () => {
      throw new Error("se cayó");
    });
    const t = setup({ router });
    const { hash } = await repo.readNote(NOTE);
    await repo.saveNote(NOTE, `${TEXT}Otra línea con bastante texto para pasar el mínimo de cambio.\n`, hash);
    await vi.waitFor(() => expect(t.decisions).toHaveLength(1), { timeout: 5000 });
    expect(t.decisions[0]).toMatchObject({ intervene: false, reason: "falso: se cayó" });
    expect((await git("log", "-1", "--format=%s")).trim()).toBe("docs: autosave");
    expect(await git("status", "--porcelain")).toBe("");
    expect(t.thinks).toEqual([]);
  });

  it("stop() deja de escuchar el repo", async () => {
    await repo.close();
    repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 0.05 });
    const { router, calls } = fakeRouter(async () => YES);
    const t = setup({ router });
    t.buddy.stop();
    const seen: UserCommit[] = [];
    repo.onUserCommit((commit) => seen.push(commit));
    const { hash } = await repo.readNote(NOTE);
    await repo.saveNote(NOTE, `${TEXT}Otra línea con bastante texto para pasar el mínimo de cambio.\n`, hash);
    await vi.waitFor(() => expect(seen).toHaveLength(1), { timeout: 5000 });
    expect(t.decisions).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe("registro de decisiones del router", () => {
  it("una intervención queda pending con los comentarios del turno y el estado exacto que vio el router", async () => {
    const decisions = createDecisionLog({ repo, author: USER });
    const { router, calls } = fakeRouter(async () => YES);
    const t = setup({ router, decisions, created: [{ id: "c_1", passage: LINE }] });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(async () => expect(await decisions.list()).toHaveLength(1));
    const [record] = await decisions.list();
    expect(record).toMatchObject({
      notePath: NOTE,
      state: buildState(calls[0] as RouterInput),
      decision: { how: "cuestionar", route: "auto" },
      commentIds: ["c_1"],
      passages: { c_1: LINE },
      outcome: "pending",
    });
  });

  it("cuando el router calla queda silent y sin comentarios", async () => {
    const decisions = createDecisionLog({ repo, author: USER });
    const { router } = fakeRouter(async () => NO);
    const t = setup({ router, decisions });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(async () => expect(await decisions.list()).toHaveLength(1));
    expect((await decisions.list())[0]).toMatchObject({ outcome: "silent", commentIds: [] });
  });

  it("si think no crea comentarios, la decisión queda silent", async () => {
    const decisions = createDecisionLog({ repo, author: USER });
    const { router } = fakeRouter(async () => YES);
    const t = setup({ router, decisions, created: [] });
    t.buddy.onUserCommit(trigger());
    await vi.waitFor(async () => expect(await decisions.list()).toHaveLength(1));
    expect((await decisions.list())[0]?.outcome).toBe("silent");
  });

  it("las reglas previas al router (cambio pequeño, enfriamiento) no registran nada", async () => {
    const decisions = createDecisionLog({ repo, author: USER });
    const { router } = fakeRouter(async () => YES);
    const t = setup({ router, decisions });
    const small = ["@@ -1,1 +1,1 @@", "-hola mundo", "+hola mundo!!", ""].join("\n");
    t.buddy.onUserCommit(trigger({ diff: small }));
    await vi.waitFor(() => expect(t.decisions).toHaveLength(1));
    expect(await decisions.list()).toEqual([]);
  });
});

async function readUntilTurnEnd(response: Response, abort: AbortController): Promise<BuddyEvent[]> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: BuddyEvent[] = [];
  let buffer = "";
  while (!events.some((event) => event.type === "turn.end")) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      if (data) events.push(BuddyEventSchema.parse(JSON.parse(data.slice("data: ".length))));
    }
  }
  abort.abort();
  return events;
}

describe("integración: autosave → router → think", () => {
  it("el autosave real dispara un turno think cuyo comentario queda en un commit de IA posterior al del autosave", async () => {
    await repo.close();
    repo = await openNotesRepo({
      dir,
      user: USER,
      autosaveCommitSeconds: 0.05,
      beforeUserCommit: (changed) => makeReanchorHook(repo)(changed),
    });
    const config = AppConfig.parse({ ...CONFIG, memory: { enabled: false } });
    const context: AppContext = {
      repo,
      config,
      makeEngine: () =>
        engineOf(scripted([[{ tool: "comment", input: { quote: LINE, kind: "question", body: "¿Y de dónde sale el agua?" } }]])),
    };
    setContext(context);
    const { router, calls } = fakeRouter(async () => YES);
    const buddy = startBuddy({
      repo,
      router: () => router,
      runThink: (req) => runProactiveThink(context, req, (event) => buddyHub().publish(req.path, event)),
    });
    stopBuddy = buddy.stop;

    const abort = new AbortController();
    const stream = buddyEventsResponse(NOTE, abort.signal);
    expect(stream.headers.get("content-type")).toContain("text/event-stream");
    const reading = readUntilTurnEnd(stream, abort);

    const { hash } = await repo.readNote(NOTE);
    const saved = `${TEXT}Las plantas también respiran de noche, aunque no lo parezca.\n`;
    await repo.saveNote(NOTE, saved, hash);
    const events = await reading;

    expect(calls).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "buddy.decision", intervene: true, how: "cuestionar" });
    expect(events[1]).toMatchObject({ type: "turn.start", action: "think" });
    expect(events.map((event) => event.type)).toContain("comment.created");
    expect(events.at(-1)).toMatchObject({ type: "turn.end", status: "ok" });

    const log = (await git("log", "-2", "--format=%ae%x09%s")).trim().split("\n");
    expect(log[0]).toBe("ai@local\tai(comment): 1 comentario");
    expect(log[1]).toBe(`${USER.email}\tdocs: autosave`);
    expect(await git("log", "-1", "--format=%B")).toContain("Acción: think");
    const comments = JSON.parse(await readFile(join(dir, "bio/fotosintesis.md.meta/comments.json"), "utf8")) as {
      comments: { thread: { body: string }[] }[];
    };
    expect(comments.comments[0]?.thread[0]?.body).toBe("¿Y de dónde sale el agua?");
    expect(await readFile(join(dir, NOTE), "utf8")).toBe(saved);
  });

  it("GET /api/buddy/events valida la ruta y abre un stream SSE", async () => {
    setContext({ repo, config: CONFIG });
    expect((await getBuddyEvents(request("GET", "/api/buddy/events?path=nota.txt"))).status).toBe(400);
    const abort = new AbortController();
    const response = await getBuddyEvents(
      new Request(`http://localhost/api/buddy/events?path=${encodeURIComponent(NOTE)}`, { signal: abort.signal }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    abort.abort();
  });
});
