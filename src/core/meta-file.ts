import { randomBytes } from "node:crypto";
import type { z } from "zod";
import { createAnchor, resolveAnchor } from "./anchoring";
import { RepoError } from "./notes-repo";
import type { Anchor, Range } from "./schemas";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** ULID (48 bits de tiempo + 80 de azar) en base32 Crockford, 26 caracteres. */
export function newUlid(now: number = Date.now()): string {
  let time = "";
  let remaining = now;
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD[remaining % 32] + time;
    remaining = Math.floor(remaining / 32);
  }
  let random = "";
  for (const byte of randomBytes(16)) random += CROCKFORD[byte % 32];
  return time + random;
}

export function parseMetaFile<S extends z.ZodType>(
  schema: S,
  empty: z.infer<S>,
  json: string | null,
  filePath: string,
): z.infer<S> {
  if (json === null) return empty;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new RepoError("invalid_meta", `JSON inválido en ${filePath}`, { filePath, cause: String(error) });
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new RepoError("invalid_meta", `esquema inválido en ${filePath}`, { filePath, issues: parsed.error.issues });
  }
  return parsed.data;
}

export function serializeMetaFile(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export type Reanchored = { anchor: Anchor; range: Range | null; changed: boolean };

/** Resuelve el ancla contra text; si el rango no se encontró de forma exacta, regenera el ancla. */
export function reanchor(text: string, anchor: Anchor): Reanchored {
  const resolution = resolveAnchor(text, anchor);
  if (resolution === null) return { anchor, range: null, changed: false };
  if (resolution.method === "exact") return { anchor, range: resolution.range, changed: false };
  return { anchor: createAnchor(text, resolution.range), range: resolution.range, changed: true };
}
