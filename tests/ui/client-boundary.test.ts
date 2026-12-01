import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const IMPORT = /(?:from|import)\s+["']([^"']+)["']/g;

function resolveLocal(from: string, spec: string): string {
  const base = resolve(dirname(from), spec);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error(`no encuentro ${spec} desde ${from}`);
}

function externalImports(entry: string): string[] {
  const seen = new Set<string>();
  const external = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const spec = match[1] ?? "";
      if (spec.startsWith(".")) visit(resolveLocal(file, spec));
      else external.add(spec);
    }
  };
  visit(join(root, entry));
  return [...external];
}

describe("lo que importa el cliente no arrastra módulos de Node", () => {
  it.each(["src/lib/turn-client.ts", "src/app/(ui)/api.ts", "src/app/(ui)/comentarios.ts"])("%s", (entry) => {
    const nodeOnly = externalImports(entry).filter((spec) => spec.startsWith("node:") || spec === "ai");
    expect(nodeOnly).toEqual([]);
  });
});
