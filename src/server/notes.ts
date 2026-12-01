import { parseCommentsFile, serializeCommentsFile } from "../core/comments-store";
import { parseMetaFile, serializeMetaFile } from "../core/meta-file";
import type { NotesRepo } from "../core/notes-repo";
import { metaDirOf } from "../core/paths";
import { type Comment, NoteSettings } from "../core/schemas";
import { HttpError } from "./http";

export function settingsFile(path: string): string {
  return `${metaDirOf(path)}/settings.json`;
}

export function commentsFile(path: string): string {
  return `${metaDirOf(path)}/comments.json`;
}

/** Lanza not_found si la nota no existe. */
export async function readSettings(repo: NotesRepo, path: string): Promise<NoteSettings> {
  await repo.readNote(path);
  const file = settingsFile(path);
  return parseMetaFile(NoteSettings, NoteSettings.parse({ version: 1 }), await repo.readFile(file), file);
}

export async function readComments(repo: NotesRepo, path: string): Promise<Comment[]> {
  const file = commentsFile(path);
  return parseCommentsFile(await repo.readFile(file), file).comments;
}

export function requireComment(comments: Comment[], id: string): Comment {
  const comment = comments.find((entry) => entry.id === id);
  if (!comment) throw new HttpError(404, "comment_not_found", `no hay un comentario ${id}`);
  return comment;
}

export function serializeComments(comments: Comment[]): string {
  return serializeCommentsFile({ version: 1, comments });
}

export function serializeSettings(settings: NoteSettings): string {
  return serializeMetaFile(settings);
}
