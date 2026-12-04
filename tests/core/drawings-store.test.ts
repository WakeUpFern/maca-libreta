import { describe, expect, it } from "vitest";
import { createAnchor } from "../../src/core/anchoring";
import {
  newDrawingId,
  parseDrawingsFile,
  reanchorDrawings,
  serializeDrawingsFile,
} from "../../src/core/drawings-store";
import { RepoError } from "../../src/core/notes-repo";
import type { Drawing } from "../../src/core/schemas";

const PHRASE = "la red neuronal aprende";
const META = "a.md.meta/drawings.json";

function makeDrawing(text: string): Drawing {
  const from = text.indexOf(PHRASE);
  const id = newDrawingId();
  return {
    id,
    anchor: createAnchor(text, { from, to: from + PHRASE.length }),
    title: "Red",
    author: "ai",
    format: "svg",
    file: `drawings/${id}.svg`,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("drawings-store", () => {
  it("newDrawingId cumple el esquema", () => {
    expect(newDrawingId()).toMatch(/^d_[0-9A-Z]{26}$/);
  });

  it("null es vacío, round-trip y errores invalid_meta", () => {
    expect(parseDrawingsFile(null, META)).toEqual({ version: 1, drawings: [] });
    const text = `Aquí ${PHRASE} bien.`;
    const file = { version: 1 as const, drawings: [makeDrawing(text)] };
    const json = serializeDrawingsFile(file);
    expect(json.endsWith("\n")).toBe(true);
    expect(parseDrawingsFile(json, META)).toEqual(file);
    expect(() => parseDrawingsFile("[]", META)).toThrow(RepoError);
    try {
      parseDrawingsFile("{", META);
    } catch (error) {
      expect((error as RepoError).code).toBe("invalid_meta");
    }
  });

  it("reancla tras un cambio y deja el ancla intacta si el texto está igual", () => {
    const text = `Aquí ${PHRASE} bien.`;
    const d = makeDrawing(text);
    expect(reanchorDrawings(text, [d]).changed).toBe(false);
    const next = text.replace("aprende", "aprendía");
    const result = reanchorDrawings(next, [d]);
    expect(result.changed).toBe(true);
    expect(result.drawings[0]?.anchor.exact).toBe("la red neuronal aprendía");
    expect(result.ranges.get(d.id)).not.toBeNull();
  });

  it("dibujo huérfano: range null y ancla conservada", () => {
    const d = makeDrawing(`Aquí ${PHRASE} bien.`);
    const result = reanchorDrawings("nada parecido", [d]);
    expect(result.ranges.get(d.id)).toBeNull();
    expect(result.drawings[0]).toEqual(d);
    expect(result.changed).toBe(false);
  });
});
