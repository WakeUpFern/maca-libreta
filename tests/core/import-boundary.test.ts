import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const CORE_DIR = join(process.cwd(), "src", "core");
const SOURCE_FILE = /\.tsx?$/;
const FORBIDDEN = /^(next(\/|$)|react(\/|$)|react-dom(\/|$)|@\/app(\/|$))/;
const IMPORT_SPECIFIER =
  /(?:\bimport|\bexport)\s[^;'"]*?\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)|\brequire\(\s*["']([^"']+)["']\s*\)/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

function forbiddenImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const specifiers = [...source.matchAll(IMPORT_SPECIFIER)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? match[4] ?? "",
  );
  return specifiers.filter((specifier) => FORBIDDEN.test(specifier));
}

describe("frontera de imports de src/core", () => {
  it("ningun archivo de src/core importa next, react, react-dom ni @/app", () => {
    const violations = sourceFiles(CORE_DIR).flatMap((file) =>
      forbiddenImports(file).map(
        (specifier) => `${relative(process.cwd(), file)} -> ${specifier}`,
      ),
    );

    expect(violations).toEqual([]);
  });
});
