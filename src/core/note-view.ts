import { parseCommentsFile, reanchorComments, serializeCommentsFile } from "./comments-store";
import { parseDrawingsFile, reanchorDrawings, serializeDrawingsFile } from "./drawings-store";
import { log } from "./log";
import { parseMetaFile } from "./meta-file";
import { type FileChange, type NotesRepo, RepoError } from "./notes-repo";
import { metaDirOf, normalizeNotePath } from "./paths";
import { NoteSettings, type NoteView } from "./schemas";
import { sanitizeSvg } from "./svg-sanitize";

const DRAWING_FILE = /^drawings\/d_[0-9A-Z]{26}\.(svg|html|md)$/;

function metaPaths(path: string) {
  const dir = metaDirOf(path);
  return {
    dir,
    comments: `${dir}/comments.json`,
    drawings: `${dir}/drawings.json`,
    settings: `${dir}/settings.json`,
  };
}

/** Arma NoteView leyendo .md, settings.json, comments.json, drawings.json y cada archivo de dibujo (el SVG se re-sanitiza al servir; html y md se entregan tal cual). No escribe. */
export async function loadNoteView(repo: NotesRepo, path: string): Promise<NoteView> {
  const notePath = normalizeNotePath(path);
  const { content, hash } = await repo.readNote(notePath);
  const meta = metaPaths(notePath);
  const [settingsJson, commentsJson, drawingsJson] = await Promise.all([
    repo.readFile(meta.settings),
    repo.readFile(meta.comments),
    repo.readFile(meta.drawings),
  ]);

  const settings = parseMetaFile(NoteSettings, NoteSettings.parse({ version: 1 }), settingsJson, meta.settings);
  const comments = reanchorComments(content, parseCommentsFile(commentsJson, meta.comments).comments);
  const drawings = reanchorDrawings(content, parseDrawingsFile(drawingsJson, meta.drawings).drawings);

  const served: NoteView["drawings"] = [];
  for (const drawing of drawings.drawings) {
    if (!DRAWING_FILE.test(drawing.file) || !drawing.file.endsWith(`.${drawing.format}`)) {
      throw new RepoError("invalid_meta", `ruta de dibujo inválida en ${meta.drawings}`, { file: drawing.file });
    }
    const raw = await repo.readFile(`${meta.dir}/${drawing.file}`);
    if (raw === null) {
      log.error("dibujo sin archivo", { note: notePath, id: drawing.id });
      continue;
    }
    const range = drawings.ranges.get(drawing.id) ?? null;
    if (drawing.format !== "svg") {
      served.push({ ...drawing, range, content: raw });
      continue;
    }
    const clean = sanitizeSvg(raw);
    if (!clean.ok) {
      log.error("svg de dibujo no sanitizable", { note: notePath, id: drawing.id, code: clean.code });
      continue;
    }
    served.push({ ...drawing, range, content: clean.svg });
  }

  return {
    path: notePath,
    content,
    hash,
    settings,
    comments: comments.comments.map((comment) => ({ ...comment, range: comments.ranges.get(comment.id) ?? null })),
    drawings: served,
  };
}

/** Implementación de beforeUserCommit: reancla y devuelve los .json que cambiaron. */
export function makeReanchorHook(repo: NotesRepo): (changedNotes: string[]) => Promise<FileChange[]> {
  return async (changedNotes) => {
    const changes: FileChange[] = [];
    for (const path of changedNotes) {
      const text = await repo.readFile(path);
      if (text === null) continue;
      const meta = metaPaths(path);

      const commentsJson = await repo.readFile(meta.comments);
      if (commentsJson !== null) {
        const file = parseCommentsFile(commentsJson, meta.comments);
        const result = reanchorComments(text, file.comments);
        if (result.changed) {
          changes.push({ path: meta.comments, content: serializeCommentsFile({ ...file, comments: result.comments }) });
        }
      }

      const drawingsJson = await repo.readFile(meta.drawings);
      if (drawingsJson !== null) {
        const file = parseDrawingsFile(drawingsJson, meta.drawings);
        const result = reanchorDrawings(text, file.drawings);
        if (result.changed) {
          changes.push({ path: meta.drawings, content: serializeDrawingsFile({ ...file, drawings: result.drawings }) });
        }
      }
    }
    return changes;
  };
}
