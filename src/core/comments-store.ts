import { type Comment, CommentsFile, type Range } from "./schemas";
import { newUlid, parseMetaFile, reanchor, serializeMetaFile } from "./meta-file";

export function parseCommentsFile(json: string | null, filePath: string): CommentsFile {
  return parseMetaFile(CommentsFile, { version: 1, comments: [] }, json, filePath);
}

export function serializeCommentsFile(f: CommentsFile): string {
  return serializeMetaFile(f);
}

export function newCommentId(): string {
  return `c_${newUlid()}`;
}

/** Reancla todos los comentarios contra text (SPEC §10.3). */
export function reanchorComments(
  text: string,
  comments: Comment[],
): { comments: Comment[]; ranges: Map<string, Range | null>; changed: boolean } {
  const ranges = new Map<string, Range | null>();
  let changed = false;
  const updated = comments.map((comment) => {
    const result = reanchor(text, comment.anchor);
    ranges.set(comment.id, result.range);
    let status = comment.status;
    if (result.range === null) {
      if (status === "open") status = "orphaned";
    } else if (status === "orphaned") {
      status = "open";
    }
    if (!result.changed && status === comment.status) return comment;
    changed = true;
    return { ...comment, anchor: result.anchor, status };
  });
  return { comments: updated, ranges, changed };
}
