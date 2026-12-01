import { type Drawing, DrawingsFile, type Range } from "./schemas";
import { newUlid, parseMetaFile, reanchor, serializeMetaFile } from "./meta-file";

export function parseDrawingsFile(json: string | null, filePath: string): DrawingsFile {
  return parseMetaFile(DrawingsFile, { version: 1, drawings: [] }, json, filePath);
}

export function serializeDrawingsFile(f: DrawingsFile): string {
  return serializeMetaFile(f);
}

export function newDrawingId(): string {
  return `d_${newUlid()}`;
}

/** Reancla los dibujos contra text. Un dibujo huérfano conserva su ancla y su range es null. */
export function reanchorDrawings(
  text: string,
  drawings: Drawing[],
): { drawings: Drawing[]; ranges: Map<string, Range | null>; changed: boolean } {
  const ranges = new Map<string, Range | null>();
  let changed = false;
  const updated = drawings.map((drawing) => {
    const result = reanchor(text, drawing.anchor);
    ranges.set(drawing.id, result.range);
    if (!result.changed) return drawing;
    changed = true;
    return { ...drawing, anchor: result.anchor };
  });
  return { drawings: updated, ranges, changed };
}
