export const CONTEXT_MAX_BYTES = 16_384;
export const PERSONA_PATH = ".notes-app/persona.md";
export const FOLDER_FILE = "AGENTS.md";
export const MEMORY_FILE = ".maca/memoria.md";

export type ContextSource = {
  kind: "persona" | "folder" | "memory";
  path: string;
  content: string;
  truncated: boolean;
};

export type InheritedContext = {
  sources: ContextSource[];
  totalBytes: number;
  truncated: boolean;
};

type ChainEntry = { kind: ContextSource["kind"]; path: string };

/** `.maca/memoria.md` de la carpeta de la nota. */
export function memoryPathOf(notePath: string): string {
  return [...notePath.split("/").slice(0, -1), MEMORY_FILE].join("/");
}

/** Fuentes que hereda una nota, de la más lejana a la más cercana. */
export function contextChain(notePath: string): ChainEntry[] {
  const folders = notePath.split("/").slice(0, -1);
  const chain: ChainEntry[] = [{ kind: "persona", path: PERSONA_PATH }];
  for (let depth = 0; depth <= folders.length; depth++) {
    const agentsPath = [...folders.slice(0, depth), FOLDER_FILE].join("/");
    if (agentsPath !== notePath) chain.push({ kind: "folder", path: agentsPath });
  }
  chain.push({ kind: "memory", path: memoryPathOf(notePath) });
  return chain;
}

type Loaded = { kind: ContextSource["kind"]; path: string; text: string; bytes: Uint8Array };

/** Corta bytes a un límite de carácter UTF-8: retrocede si el byte siguiente es continuación. */
function charBoundary(bytes: Uint8Array, limit: number): number {
  let end = limit;
  while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end--;
  return end;
}

export async function loadInheritedContext(
  notePath: string,
  read: (relPath: string) => Promise<string | null>,
  maxBytes: number = CONTEXT_MAX_BYTES,
): Promise<InheritedContext> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const loaded: Loaded[] = [];
  for (const entry of contextChain(notePath)) {
    const text = await read(entry.path);
    if (text === null) continue;
    loaded.push({ ...entry, text, bytes: encoder.encode(text) });
  }

  let excess = loaded.reduce((sum, s) => sum + s.bytes.length, 0) - maxBytes;
  let totalBytes = 0;
  let anyTruncated = false;
  const sources: ContextSource[] = [];
  for (const source of loaded) {
    let { bytes, text } = source;
    let truncated = false;
    if (excess > 0) {
      const keep = charBoundary(bytes, bytes.length - Math.min(excess, bytes.length));
      excess -= bytes.length - keep;
      truncated = keep < bytes.length;
      if (truncated) {
        bytes = bytes.subarray(0, keep);
        text = decoder.decode(bytes);
        anyTruncated = true;
      }
    }
    if (bytes.length === 0 && truncated) continue;
    totalBytes += bytes.length;
    sources.push({ kind: source.kind, path: source.path, content: text, truncated });
  }

  return { sources, totalBytes, truncated: anyTruncated };
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Bloques <contexto origen="..."> en orden; cadena vacía si no hay fuentes. */
export function renderInheritedContext(ctx: InheritedContext): string {
  return ctx.sources
    .map((s) => `<contexto origen="${escapeAttribute(s.path)}">\n${s.content}\n</contexto>`)
    .join("\n\n");
}
