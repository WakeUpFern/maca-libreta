import type { NotesRepo } from "./notes-repo";

export type SearchHit = { path: string; line: number; snippet: string };

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const MAX_QUERY = 200;
const SNIPPET = 200;

/** NFD sin marcas diacríticas, en minúsculas. Se aplica por carácter para que las posiciones se puedan mapear. */
export function normalizeForSearch(text: string): string {
  return [...text].map((char) => char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()).join("");
}

type Match = { start: number; end: number };

/** Rango de la coincidencia en el texto original, o null. `key` ya viene normalizada. */
function findMatch(line: string, key: string): Match | null {
  if (!normalizeForSearch(line).includes(key)) return null;

  let normalized = "";
  const origin: number[] = [];
  let offset = 0;
  for (const char of line) {
    const piece = normalizeForSearch(char);
    for (let k = 0; k < piece.length; k++) origin.push(offset);
    normalized += piece;
    offset += char.length;
  }

  const at = normalized.indexOf(key);
  const lastOriginal = origin[at + key.length - 1]!;
  const codePoint = line.codePointAt(lastOriginal) ?? 0;
  return { start: origin[at]!, end: lastOriginal + (codePoint > 0xffff ? 2 : 1) };
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function snippetOf(line: string, match: Match): string {
  if (line.length <= SNIPPET) return line;

  const room = SNIPPET - (match.end - match.start);
  let start = Math.min(Math.max(0, match.start - Math.floor(room / 2)), line.length - SNIPPET);
  let end = start + SNIPPET;
  if (start > 0 && isLowSurrogate(line.charCodeAt(start))) start += 1;
  if (end < line.length && isHighSurrogate(line.charCodeAt(end - 1))) end -= 1;

  return `${start > 0 ? "…" : ""}${line.slice(start, end)}${end < line.length ? "…" : ""}`;
}

export async function searchNotes(
  repo: NotesRepo,
  query: string,
  opts?: { limit?: number },
): Promise<SearchHit[]> {
  const needle = query.trim();
  const requested = opts?.limit ?? DEFAULT_LIMIT;
  const limit = Number.isFinite(requested) ? Math.min(Math.max(0, Math.floor(requested)), MAX_LIMIT) : DEFAULT_LIMIT;
  if (needle === "" || needle.length > MAX_QUERY || limit === 0) return [];

  const key = normalizeForSearch(needle);
  const hits: SearchHit[] = [];
  for (const { path } of await repo.listNotes()) {
    const { content } = await repo.readNote(path);
    const lines = content.split("\n");
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!.replace(/\r$/, "");
      const match = findMatch(line, key);
      if (match === null) continue;
      hits.push({ path, line: index + 1, snippet: snippetOf(line, match) });
      if (hits.length === limit) return hits;
    }
  }
  return hits;
}
