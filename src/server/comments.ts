import type { Comment } from "../core/schemas";
import type { AppContext } from "./context";
import { commentsFile, readComments, requireComment, serializeComments } from "./notes";

/**
 * Cambia un comentario y lo commitea como usuario, dentro del mutex del repo
 * (turn_in_progress si hay un turno, para que el turno no pise el cambio al commitear).
 */
export async function updateComment(
  context: AppContext,
  path: string,
  id: string,
  message: string,
  change: (comment: Comment, noteContent: string) => Comment,
): Promise<Comment> {
  const { repo, config } = context;
  return repo.withLock(async () => {
    const { content } = await repo.readNote(path);
    const comments = await readComments(repo, path);
    const target = requireComment(comments, id);
    const updated = change(target, content);
    const next = comments.map((entry) => (entry === target ? updated : entry));
    await repo.commitFiles([{ path: commentsFile(path), content: serializeComments(next) }], config.user, message);
    return updated;
  });
}
