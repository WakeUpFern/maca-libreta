import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { simpleGit, type SimpleGit } from "simple-git";
import type { AppConfig, CommitInfo } from "./schemas";
import { memoryPathOf, PERSONA_PATH } from "./context-files";
import { log } from "./log";
import { InvalidPathError, isNotePath, metaDirOf, normalizeNotePath, resolveInVault } from "./paths";
import { defaultProviders, findInPath } from "./providers";

export type Person = { name: string; email: string };
export const AI_EMAIL = "ai@local";

type RepoErrorCode =
  | "not_found"
  | "already_exists"
  | "note_exists"
  | "hash_mismatch"
  | "turn_in_progress"
  | "repo_busy"
  | "revert_conflict"
  | "invalid_meta";

export class RepoError extends Error {
  constructor(
    readonly code: RepoErrorCode,
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = "RepoError";
  }
}

export type FileChange = { path: string; content: string | null };

/** Un commit de autosave visto desde una nota: `diff` es el patch del `.md` solo, sin `.meta/`. */
export type UserCommit = { notePath: string; sha: string; diff: string };

/** Una nota guardada y luego quieta: `diff` es contra el texto que el oyente vio la última vez (la primera vez, contra el último commit). */
export type UserIdle = { notePath: string; diff: string };

export interface NotesRepo {
  readonly dir: string;
  listNotes(): Promise<{ path: string; updatedAt: string }[]>;
  readNote(path: string): Promise<{ content: string; hash: string }>;
  /** Sin `commit`, el commit es del usuario con `docs: crea <path>`. */
  createNote(path: string, content: string, commit?: { author: Person; message: string }): Promise<{ hash: string; sha: string }>;
  saveNote(path: string, content: string, baseHash: string): Promise<{ hash: string }>;
  renameNote(from: string, to: string): Promise<{ sha: string }>;
  deleteNote(path: string): Promise<{ sha: string }>;
  readFile(relPath: string): Promise<string | null>;
  /** Lee cualquier archivo del vault (incluidos .notes-app/ y .maca/); null si no existe. Lanza InvalidPathError si sale del vault. */
  readVaultFile(relPath: string): Promise<string | null>;
  /** Escribe los archivos dados y hace UN commit solo con esas rutas. */
  commitFiles(files: FileChange[], author: Person, message: string): Promise<{ sha: string } | { sha: null }>;
  /** Escribe los archivos dados sin commitear. Solo para rutas que git ignora (p. ej. la persona fuera de git). */
  writeUntracked(files: FileChange[]): Promise<void>;
  /** Commit del usuario "docs: autosave" con todo lo pendiente; no-op si no hay cambios. Llama a beforeUserCommit antes. */
  flushUserChanges(): Promise<{ sha: string | null }>;
  /** Avisa tras cada commit del temporizador de autosave (§9.4), una vez por nota que sigue en disco. Devuelve la baja. */
  onUserCommit(listener: (commit: UserCommit) => void): () => void;
  /** Avisa `idleSeconds` después del último `saveNote` de cada nota (6 s por defecto). Devuelve la baja. */
  onUserIdle(listener: (idle: UserIdle) => void): () => void;
  /** true mientras alguien tiene el mutex de turno (`withLock`). */
  turnInProgress(): boolean;
  history(path: string, limit?: number): Promise<CommitInfo[]>;
  diff(sha: string, path: string): Promise<{ sha: string; patch: string; files: string[] }>;
  /** git revert de un commit de IA que toca la nota, su .meta/, la memoria de su carpeta o la persona; vacía cambios del usuario antes. Conflicto -> abort + RepoError revert_conflict con el patch en detail. */
  revert(sha: string, path: string, beforeCommit?: (paths: string[]) => Promise<FileChange[]>): Promise<{ sha: string }>;
  /** Ejecuta fn con el mutex del repo; si está tomado lanza turn_in_progress; con `wait` espera a que se libere. */
  withLock<T>(fn: () => Promise<T>, opts?: { wait?: boolean }): Promise<T>;
  close(): Promise<void>;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const SHA_PATTERN = /^[0-9a-f]{7,40}$/;
const BUSY_MARKERS = ["MERGE_HEAD", "REVERT_HEAD", "CHERRY_PICK_HEAD"];
const LITERAL = "--literal-pathspecs";
const PLAIN = ["-c", "core.quotepath=off"];
const FIELD = "\x1f";
const RECORD = "\x1e";
const AUTOSAVE_MESSAGE = "docs: autosave";
const DEFAULT_IDLE_SECONDS = 6;
const execFileAsync = promisify(execFile);

/** Patch unificado de `before` a `after` sin tocar el repo. Vacío si son iguales. */
async function textDiff(before: string, after: string): Promise<string> {
  if (before === after) return "";
  const tmp = await mkdtemp(join(tmpdir(), "maca-diff-"));
  try {
    await writeFile(join(tmp, "antes.md"), before, "utf8");
    await writeFile(join(tmp, "despues.md"), after, "utf8");
    try {
      return (await execFileAsync("git", ["diff", "--no-index", "--no-color", "--", "antes.md", "despues.md"], { cwd: tmp, maxBuffer: 64 * 1024 * 1024 })).stdout;
    } catch (error) {
      const failed = error as { code?: unknown; stdout?: unknown };
      if (failed.code === 1 && typeof failed.stdout === "string") return failed.stdout;
      throw error;
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

type Options = {
  dir: string;
  user: Person;
  autosaveCommitSeconds: number;
  /** Silencio tras el último guardado de una nota antes de avisar a `onUserIdle`. Por defecto 6. */
  idleSeconds?: number;
  beforeUserCommit?: (changedNotes: string[]) => Promise<FileChange[]>;
};

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

function lines(output: string): string[] {
  return output.split("\n").filter((line) => line !== "");
}

function inNoteScope(file: string, notePath: string): boolean {
  return file === notePath || file.startsWith(`${metaDirOf(notePath)}/`);
}

function inRevertScope(file: string, notePath: string): boolean {
  return inNoteScope(file, notePath) || file === memoryPathOf(notePath) || file === PERSONA_PATH;
}

class Repo implements NotesRepo {
  private tail: Promise<unknown> = Promise.resolve();
  private turnHeld = false;
  private readonly lockWaiters: (() => void)[] = [];
  private timer: NodeJS.Timeout | undefined;
  private closed = false;
  private readonly commitListeners = new Set<(commit: UserCommit) => void>();
  private readonly idleListeners = new Set<(idle: UserIdle) => void>();
  private readonly idleTimers = new Map<string, NodeJS.Timeout>();
  private readonly seen = new Map<string, string>();

  constructor(private readonly options: Options, readonly dir: string) {}

  private gitAs(person: Person): SimpleGit {
    return simpleGit({
      baseDir: this.dir,
      config: [
        `user.name=${person.name}`,
        `user.email=${person.email}`,
      ],
    });
  }

  private get git(): SimpleGit {
    return this.gitAs(this.options.user);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private assertNotBusy(): void {
    for (const marker of BUSY_MARKERS) {
      if (existsSync(join(this.dir, ".git", marker))) {
        throw new RepoError("repo_busy", `el repo tiene una operación a medias (${marker}); resuélvela a mano`);
      }
    }
  }

  private async resolveRel(rel: string): Promise<string> {
    const path = rel.normalize("NFC");
    for (const segment of path.split("/")) {
      if (segment === "" || segment === "." || segment === "..") {
        throw new InvalidPathError(`ruta inválida: ${rel}`);
      }
      if (segment.toLowerCase() === ".git") throw new InvalidPathError("ruta inválida: .git");
    }
    const root = await realpath(this.dir);
    let current = join(root, path);
    for (;;) {
      try {
        const real = await realpath(current);
        if (real !== root && !real.startsWith(root + sep)) {
          throw new InvalidPathError("la ruta sale del vault");
        }
        break;
      } catch (error) {
        if (error instanceof InvalidPathError) throw error;
        if (!isErrno(error, "ENOENT") && !isErrno(error, "ENOTDIR")) throw error;
        const parent = dirname(current);
        if (parent === current) throw error;
        current = parent;
      }
    }
    return join(root, path);
  }

  private async writeAtomic(abs: string, content: string | null): Promise<void> {
    if (content === null) {
      await rm(abs, { force: true });
      return;
    }
    await mkdir(dirname(abs), { recursive: true });
    const tmpDir = join(this.dir, ".git", "maca-tmp");
    await mkdir(tmpDir, { recursive: true });
    const tmp = join(tmpDir, randomBytes(8).toString("hex"));
    await writeFile(tmp, content, "utf8");
    try {
      await rename(tmp, abs);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }

  private async writeChanges(files: FileChange[]): Promise<void> {
    for (const file of files) {
      await this.writeAtomic(await this.resolveRel(file.path), file.content);
    }
  }

  private async head(): Promise<string> {
    return (await this.git.raw(["rev-parse", "HEAD"])).trim();
  }

  private async tracked(path: string): Promise<boolean> {
    return (await this.git.raw([LITERAL, "ls-files", "--", path])).trim() !== "";
  }

  private async usable(paths: string[]): Promise<string[]> {
    const result: string[] = [];
    for (const path of new Set(paths)) {
      const onDisk = await lstat(join(this.dir, path)).then(
        () => true,
        () => false,
      );
      if (onDisk || (await this.tracked(path))) result.push(path);
    }
    return result;
  }

  private async commitPaths(person: Person, message: string, paths: string[]): Promise<string | null> {
    const usable = await this.usable(paths);
    if (usable.length === 0) return null;
    await this.git.raw([LITERAL, "add", "-A", "--", ...usable]);
    const staged = await this.git.raw([LITERAL, "diff", "--cached", "--name-only", "--", ...usable]);
    if (staged.trim() === "") return null;
    await this.gitAs(person).raw([LITERAL, "commit", "--no-verify", "--no-gpg-sign", "-m", message, "--", ...usable]);
    return this.head();
  }

  private async changedPaths(): Promise<string[]> {
    const output = await this.git.raw(["status", "--porcelain", "-z", "-uall"]);
    const entries = output.split("\0").filter((entry) => entry !== "");
    const paths: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      paths.push(entry.slice(3));
      if (entry[0] === "R" || entry[0] === "C") paths.push(entries[++i]!);
    }
    return paths;
  }

  private async flushInner(): Promise<{ sha: string | null; notes: string[] }> {
    this.clearTimer();
    this.assertNotBusy();
    const changed = await this.changedPaths();
    if (changed.length === 0) return { sha: null, notes: [] };
    const notes = changed.filter(isNotePath);
    const extras = (await this.options.beforeUserCommit?.(notes)) ?? [];
    await this.writeChanges(extras);
    await this.git.raw(["add", "-A"]);
    if ((await this.git.raw(["diff", "--cached", "--name-only"])).trim() === "") return { sha: null, notes: [] };
    await this.git.raw(["commit", "--no-verify", "--no-gpg-sign", "-m", AUTOSAVE_MESSAGE]);
    return { sha: await this.head(), notes };
  }

  private async userCommits(sha: string, notes: string[]): Promise<UserCommit[]> {
    const commits: UserCommit[] = [];
    for (const notePath of new Set(notes)) {
      if (!(await this.exists(join(this.dir, notePath)))) continue;
      const diff = await this.git.raw([LITERAL, "show", "--format=", "--patch", sha, "--", notePath]);
      if (diff.trim() !== "") commits.push({ notePath, sha, diff });
    }
    return commits;
  }

  private notify(commits: UserCommit[]): void {
    for (const commit of commits) {
      for (const listener of this.commitListeners) {
        try {
          listener(commit);
        } catch (error) {
          log.error("oyente de autosave falló", { message: error instanceof Error ? error.message : String(error) });
        }
      }
    }
  }

  private autosaveNow(): Promise<UserCommit[]> {
    return this.enqueue(async () => {
      const { sha, notes } = await this.flushInner();
      if (sha === null || this.commitListeners.size === 0) return [];
      return this.userCommits(sha, notes).catch((error: unknown) => {
        log.error("no se pudo leer el diff del autosave", { message: error instanceof Error ? error.message : String(error) });
        return [];
      });
    });
  }

  private scheduleIdle(notePath: string): void {
    const previous = this.idleTimers.get(notePath);
    if (previous) clearTimeout(previous);
    if (this.closed || this.idleListeners.size === 0) return;
    const timer = setTimeout(() => {
      this.idleTimers.delete(notePath);
      this.notifyIdle(notePath).catch((error: unknown) => {
        log.error("aviso de nota quieta falló", { message: error instanceof Error ? error.message : String(error) });
      });
    }, (this.options.idleSeconds ?? DEFAULT_IDLE_SECONDS) * 1000);
    timer.unref();
    this.idleTimers.set(notePath, timer);
  }

  private async notifyIdle(notePath: string): Promise<void> {
    const idle = await this.enqueue(async (): Promise<UserIdle | null> => {
      if (this.closed || this.idleListeners.size === 0) return null;
      const current = await this.readNoteAt(notePath).catch(() => null);
      if (current === null) return null;
      const base = this.seen.get(notePath) ?? (await this.git.raw([LITERAL, "show", `HEAD:${notePath}`]).catch(() => ""));
      this.seen.set(notePath, current);
      const diff = await textDiff(base, current);
      return diff.trim() === "" ? null : { notePath, diff };
    });
    if (!idle) return;
    for (const listener of this.idleListeners) {
      try {
        listener(idle);
      } catch (error) {
        log.error("oyente de nota quieta falló", { message: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private scheduleAutosave(): void {
    this.clearTimer();
    if (this.closed) return;
    const timer = setTimeout(() => {
      this.timer = undefined;
      this.autosaveNow().then(
        (commits) => this.notify(commits),
        (error: unknown) => {
          log.error("autosave falló", { message: error instanceof Error ? error.message : String(error) });
          this.scheduleAutosave();
        },
      );
    }, this.options.autosaveCommitSeconds * 1000);
    timer.unref();
    this.timer = timer;
  }

  async listNotes(): Promise<{ path: string; updatedAt: string }[]> {
    const notes: { path: string; updatedAt: string }[] = [];
    const walk = async (rel: string): Promise<void> => {
      const entries = await readdir(join(this.dir, rel), { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".") || entry.name.endsWith(".md.meta")) continue;
        const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile() && isNotePath(path)) {
          const { mtime } = await stat(join(this.dir, path));
          notes.push({ path, updatedAt: mtime.toISOString() });
        }
      }
    };
    await walk("");
    return notes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  private async readNoteAt(path: string): Promise<string> {
    const abs = await resolveInVault(this.dir, path);
    try {
      return await readFile(abs, "utf8");
    } catch (error) {
      if (isErrno(error, "ENOENT")) throw new RepoError("not_found", `la nota no existe: ${path}`);
      throw error;
    }
  }

  async readNote(path: string): Promise<{ content: string; hash: string }> {
    const content = await this.readNoteAt(normalizeNotePath(path));
    return { content, hash: sha256(content) };
  }

  async readFile(relPath: string): Promise<string | null> {
    const abs = await this.resolveRel(relPath);
    try {
      return await readFile(abs, "utf8");
    } catch (error) {
      if (isErrno(error, "ENOENT")) return null;
      throw error;
    }
  }

  readVaultFile(relPath: string): Promise<string | null> {
    return this.readFile(relPath);
  }

  private async exists(abs: string): Promise<boolean> {
    return lstat(abs).then(
      () => true,
      () => false,
    );
  }

  createNote(path: string, content: string, commit?: { author: Person; message: string }): Promise<{ hash: string; sha: string }> {
    const note = normalizeNotePath(path);
    return this.enqueue(async () => {
      this.assertNotBusy();
      const abs = await resolveInVault(this.dir, note);
      if (await this.exists(abs)) throw new RepoError("already_exists", `la nota ya existe: ${note}`);
      await this.writeAtomic(abs, content);
      const sha = await this.commitPaths(commit?.author ?? this.options.user, commit?.message ?? `docs: crea ${note}`, [note]);
      if (sha === null) throw new Error(`no se pudo commitear ${note}`);
      return { hash: sha256(content), sha };
    });
  }

  saveNote(path: string, content: string, baseHash: string): Promise<{ hash: string }> {
    const note = normalizeNotePath(path);
    return this.enqueue(async () => {
      this.assertNotBusy();
      const current = await this.readNoteAt(note);
      if (sha256(current) !== baseHash) {
        throw new RepoError("hash_mismatch", `la nota cambió en disco: ${note}`);
      }
      if (this.idleListeners.size > 0 && !this.seen.has(note)) this.seen.set(note, current);
      await this.writeAtomic(await resolveInVault(this.dir, note), content);
      this.scheduleAutosave();
      this.scheduleIdle(note);
      return { hash: sha256(content) };
    });
  }

  renameNote(from: string, to: string): Promise<{ sha: string }> {
    const source = normalizeNotePath(from);
    const target = normalizeNotePath(to);
    return this.withLock(() =>
      this.enqueue(async () => {
        this.assertNotBusy();
        const absFrom = await resolveInVault(this.dir, source);
        const absTo = await resolveInVault(this.dir, target);
        if (!(await this.exists(absFrom))) throw new RepoError("not_found", `la nota no existe: ${source}`);
        const absFromMeta = join(this.dir, metaDirOf(source));
        const absToMeta = join(this.dir, metaDirOf(target));
        if (source === target || (await this.exists(absTo)) || (await this.exists(absToMeta))) {
          throw new RepoError("already_exists", `ya existe: ${target}`);
        }
        await mkdir(dirname(absTo), { recursive: true });
        await rename(absFrom, absTo);
        if (await this.exists(absFromMeta)) {
          try {
            await rename(absFromMeta, absToMeta);
          } catch (error) {
            await rename(absTo, absFrom);
            throw error;
          }
        }
        const sha = await this.commitPaths(this.options.user, `docs: renombra ${source} -> ${target}`, [
          source,
          target,
          metaDirOf(source),
          metaDirOf(target),
        ]);
        if (sha === null) throw new Error(`no se pudo commitear el renombrado de ${source}`);
        return { sha };
      }),
    );
  }

  deleteNote(path: string): Promise<{ sha: string }> {
    const note = normalizeNotePath(path);
    return this.withLock(() =>
      this.enqueue(async () => {
        this.assertNotBusy();
        const abs = await resolveInVault(this.dir, note);
        if (!(await this.exists(abs))) throw new RepoError("not_found", `la nota no existe: ${note}`);
        await rm(abs, { force: true });
        await rm(join(this.dir, metaDirOf(note)), { recursive: true, force: true });
        const sha = await this.commitPaths(this.options.user, `docs: borra ${note}`, [note, metaDirOf(note)]);
        if (sha === null) throw new Error(`no se pudo commitear el borrado de ${note}`);
        return { sha };
      }),
    );
  }

  commitFiles(files: FileChange[], author: Person, message: string): Promise<{ sha: string } | { sha: null }> {
    return this.enqueue(async () => {
      this.assertNotBusy();
      await this.writeChanges(files);
      const sha = await this.commitPaths(author, message, files.map((file) => file.path.normalize("NFC")));
      return sha === null ? { sha: null } : { sha };
    });
  }

  writeUntracked(files: FileChange[]): Promise<void> {
    return this.enqueue(() => this.writeChanges(files));
  }

  async flushUserChanges(): Promise<{ sha: string | null }> {
    const { sha } = await this.enqueue(() => this.flushInner());
    return { sha };
  }

  onUserCommit(listener: (commit: UserCommit) => void): () => void {
    this.commitListeners.add(listener);
    return () => this.commitListeners.delete(listener);
  }

  onUserIdle(listener: (idle: UserIdle) => void): () => void {
    this.idleListeners.add(listener);
    return () => this.idleListeners.delete(listener);
  }

  turnInProgress(): boolean {
    return this.turnHeld;
  }

  async history(path: string, limit = 50): Promise<CommitInfo[]> {
    const note = normalizeNotePath(path);
    const output = await this.git.raw([
      LITERAL,
      "log",
      "-n",
      String(Math.max(1, Math.floor(limit))),
      `--format=%H${FIELD}%an${FIELD}%ae${FIELD}%at${FIELD}%B${RECORD}`,
      "--",
      note,
      metaDirOf(note),
      memoryPathOf(note),
    ]);
    return output
      .split(RECORD)
      .map((record) => record.replace(/^\n/, ""))
      .filter((record) => record.trim() !== "")
      .map((record) => {
        const [sha = "", name = "", email = "", at = "0", ...rest] = record.split(FIELD);
        const isAi = email === AI_EMAIL;
        return {
          sha,
          author: { name, email },
          isAi,
          message: rest.join(FIELD).trim(),
          at: new Date(Number(at) * 1000).toISOString(),
          revertible: isAi,
        };
      });
  }

  private async assertCommit(sha: string): Promise<void> {
    if (!SHA_PATTERN.test(sha)) throw new RepoError("not_found", `commit inexistente: ${sha}`);
    try {
      await this.git.raw(["cat-file", "-e", `${sha}^{commit}`]);
    } catch {
      throw new RepoError("not_found", `commit inexistente: ${sha}`);
    }
  }

  async diff(sha: string, path: string): Promise<{ sha: string; patch: string; files: string[] }> {
    const note = normalizeNotePath(path);
    await this.assertCommit(sha);
    const scope = ["--", note, metaDirOf(note), memoryPathOf(note)];
    const patch = await this.git.raw([LITERAL, "show", "--format=", "--patch", sha, ...scope]);
    const files = lines(await this.git.raw([...PLAIN, LITERAL, "show", "--format=", "--name-only", sha, ...scope]));
    return { sha, patch, files };
  }

  private async resetHard(): Promise<void> {
    await this.git.raw(["revert", "--abort"]).catch(() => undefined);
    await this.git.raw(["reset", "--hard", "HEAD"]);
    for (const leftover of ["REVERT_HEAD", "sequencer"]) {
      await rm(join(this.dir, ".git", leftover), { recursive: true, force: true });
    }
  }

  revert(sha: string, path: string, beforeCommit?: (paths: string[]) => Promise<FileChange[]>): Promise<{ sha: string }> {
    const note = normalizeNotePath(path);
    return this.enqueue(async () => {
      this.assertNotBusy();
      await this.assertCommit(sha);
      const [email = "", subject = ""] = (await this.git.raw(["show", "-s", `--format=%ae${FIELD}%s`, sha]))
        .trim()
        .split(FIELD);
      const touched = lines(await this.git.raw([...PLAIN, "show", "--format=", "--name-only", sha]));
      if (email !== AI_EMAIL || !touched.some((file) => inRevertScope(file, note))) {
        throw new RepoError("not_found", `no hay un commit de IA ${sha} que toque ${note}`);
      }

      await this.flushInner();

      try {
        await this.git.raw(["revert", "--no-commit", sha]);
      } catch {
        const patch = await this.git.raw(["show", "--format=", "--patch", sha]);
        await this.resetHard();
        throw new RepoError("revert_conflict", `el revert de ${sha} entra en conflicto con cambios posteriores`, patch);
      }

      try {
        const staged = lines(await this.git.raw([...PLAIN, "diff", "--cached", "--name-only"]));
        if (staged.length === 0) {
          throw new RepoError("revert_conflict", `el revert de ${sha} no cambia nada`, "");
        }
        await this.writeChanges((await beforeCommit?.(staged)) ?? []);
        await this.git.raw(["add", "-A"]);
        await this.git.raw(["commit", "--no-verify", "--no-gpg-sign", "-m", `revert: ${subject}`]);
      } catch (error) {
        await this.resetHard();
        throw error;
      }
      return { sha: await this.head() };
    });
  }

  async withLock<T>(fn: () => Promise<T>, opts: { wait?: boolean } = {}): Promise<T> {
    while (this.turnHeld) {
      if (!opts.wait) throw new RepoError("turn_in_progress", "ya hay un turno en curso");
      await new Promise<void>((resolve) => this.lockWaiters.push(resolve));
    }
    this.turnHeld = true;
    try {
      return await fn();
    } finally {
      this.turnHeld = false;
      this.lockWaiters.shift()?.();
    }
  }

  async close(): Promise<void> {
    const pending = this.timer !== undefined;
    this.clearTimer();
    this.closed = true;
    for (const timer of this.idleTimers.values()) clearTimeout(timer);
    this.idleTimers.clear();
    if (pending) await this.flushUserChanges();
    await this.tail;
  }
}

function defaultConfig(user: Person, hasClaude: boolean): AppConfig {
  const { providers, defaultModel } = defaultProviders(hasClaude);
  return {
    version: 1,
    user,
    defaultModel,
    providers,
    autosaveCommitSeconds: 30,
    maxAgentSteps: 8,
    generation: {},
    router: { kind: "haiku", maxModel: "sonnet", threshold: 0.7 },
    memory: { enabled: true, personaInGit: true },
  };
}

export type OpenOptions = Options & {
  /** Consultado solo si config.json no existe: ¿hay `claude` en el PATH? (S27). */
  hasClaude?: () => boolean;
};

export async function openNotesRepo(opts: OpenOptions): Promise<NotesRepo> {
  const dir = resolve(opts.dir);
  await mkdir(dir, { recursive: true });
  const repo = new Repo(opts, dir);
  const git = simpleGit({
    baseDir: dir,
    config: [`user.name=${opts.user.name}`, `user.email=${opts.user.email}`],
  });

  if (!existsSync(join(dir, ".git"))) await git.raw(["init", "--initial-branch=main"]);

  const configPath = ".notes-app/config.json";
  const configCreated = !existsSync(join(dir, configPath));
  if (configCreated) {
    const hasClaude = (opts.hasClaude ?? (() => findInPath("claude", process.env.PATH) !== null))();
    await mkdir(join(dir, ".notes-app"), { recursive: true });
    await writeFile(join(dir, configPath), `${JSON.stringify(defaultConfig(opts.user, hasClaude), null, 2)}\n`, "utf8");
  }

  const hasHead = await git.raw(["rev-parse", "--verify", "HEAD"]).then(
    () => true,
    () => false,
  );
  if (!hasHead) {
    await git.raw(["add", "-A"]);
    await git.raw(["commit", "--no-verify", "--no-gpg-sign", "--allow-empty", "-m", "docs: inicializa el vault"]);
  } else if (configCreated) {
    await repo.commitFiles([{ path: configPath, content: await readFile(join(dir, configPath), "utf8") }], opts.user, "docs: crea config");
  }
  return repo;
}
