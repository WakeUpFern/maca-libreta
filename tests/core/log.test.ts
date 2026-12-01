import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log, redact } from "../../src/core/log";

const SENTINEL = "sk-test-SENTINEL-123";

describe("redact", () => {
  it("reemplaza el valor de una variable *_API_KEY por [redactado]", () => {
    expect(redact(`Bearer ${SENTINEL} fin`, { X_API_KEY: SENTINEL })).toBe("Bearer [redactado] fin");
  });

  it("ignora variables que no terminan en _API_KEY", () => {
    expect(redact(SENTINEL, { OTHER: SENTINEL })).toBe(SENTINEL);
  });

  it("ignora valores de menos de 8 caracteres y valores ausentes", () => {
    expect(redact("short", { X_API_KEY: "short" })).toBe("short");
    expect(redact("texto", { X_API_KEY: undefined })).toBe("texto");
  });
});

describe("log", () => {
  let written: string[];

  beforeEach(() => {
    written = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    process.env.X_API_KEY = SENTINEL;
  });

  afterEach(() => {
    delete process.env.X_API_KEY;
    vi.restoreAllMocks();
  });

  it("no escribe la key en stderr aunque aparezca en data", () => {
    log.error("fallo", { headers: { authorization: `Bearer ${SENTINEL}` } });
    const output = written.join("");
    expect(output).toContain("fallo");
    expect(output).not.toContain(SENTINEL);
  });

  it("escribe info en stderr sin la key", () => {
    log.info("arranque", { key: SENTINEL });
    const output = written.join("");
    expect(output).toContain("arranque");
    expect(output).not.toContain(SENTINEL);
  });
});
