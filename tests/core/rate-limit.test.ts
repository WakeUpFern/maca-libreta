import { describe, expect, it } from "vitest";
import { MAX_WAIT_MS, rateLimitedFetch, retryAfterMs } from "../../src/core/rate-limit";

const NOW = Date.parse("2026-01-01T00:00:00Z");

describe("retryAfterMs", () => {
  it("lee segundos", () => expect(retryAfterMs(new Headers({ "retry-after": "5" }), NOW)).toBe(5000));
  it("lee una fecha HTTP", () => {
    const date = new Date(NOW + 12_000).toUTCString();
    expect(retryAfterMs(new Headers({ "retry-after": date }), NOW)).toBe(12_000);
  });
  it("prefiere retry-after-ms", () => {
    expect(retryAfterMs(new Headers({ "retry-after-ms": "1500", "retry-after": "9" }), NOW)).toBe(1500);
  });
  it("devuelve null si falta o es basura", () => {
    expect(retryAfterMs(new Headers(), NOW)).toBeNull();
    expect(retryAfterMs(new Headers({ "retry-after": "pronto" }), NOW)).toBeNull();
  });
});

function fakeBase(statuses: number[], headers: HeadersInit = {}) {
  let calls = 0;
  const base = (async () => new Response("x", { status: statuses[calls++] ?? 200, headers })) as typeof fetch;
  return { base, calls: () => calls };
}

describe("rateLimitedFetch", () => {
  it("429, 429, 200 hace 3 llamadas y duerme 20 s y 40 s", async () => {
    const { base, calls } = fakeBase([429, 429, 200]);
    const slept: number[] = [];
    const waits: number[] = [];
    const fetcher = rateLimitedFetch(base, { sleep: async (ms) => void slept.push(ms), onWait: (ms) => waits.push(ms) });
    expect((await fetcher("http://x")).status).toBe(200);
    expect(calls()).toBe(3);
    expect(slept).toEqual([20_000, 40_000]);
    expect(waits).toEqual([20_000, 40_000]);
  });

  it("respeta Retry-After", async () => {
    const { base } = fakeBase([429, 200], { "retry-after": "5" });
    const slept: number[] = [];
    await rateLimitedFetch(base, { sleep: async (ms) => void slept.push(ms) })("http://x");
    expect(slept).toEqual([5000]);
  });

  it("acota la espera a MAX_WAIT_MS", async () => {
    const { base } = fakeBase([429, 200], { "retry-after": "600" });
    const slept: number[] = [];
    await rateLimitedFetch(base, { sleep: async (ms) => void slept.push(ms) })("http://x");
    expect(slept).toEqual([MAX_WAIT_MS]);
  });

  it("tres 429 devuelven el último", async () => {
    const { base, calls } = fakeBase([429, 429, 429, 200]);
    const response = await rateLimitedFetch(base, { sleep: async () => {} })("http://x");
    expect(response.status).toBe(429);
    expect(calls()).toBe(3);
  });

  it("un 200 pasa sin dormir", async () => {
    const { base } = fakeBase([200]);
    const slept: number[] = [];
    await rateLimitedFetch(base, { sleep: async (ms) => void slept.push(ms) })("http://x");
    expect(slept).toEqual([]);
  });

  it("un 503 se reintenta una vez tras 2 s", async () => {
    const { base, calls } = fakeBase([503, 503, 200]);
    const slept: number[] = [];
    const response = await rateLimitedFetch(base, { sleep: async (ms) => void slept.push(ms) })("http://x");
    expect(response.status).toBe(503);
    expect(calls()).toBe(2);
    expect(slept).toEqual([2000]);
  });

  it("abortar durante la espera rechaza con AbortError", async () => {
    const { base, calls } = fakeBase([429, 200], { "retry-after-ms": "5000" });
    const controller = new AbortController();
    const pending = rateLimitedFetch(base, {})("http://x", { signal: controller.signal });
    setTimeout(() => controller.abort(new DOMException("abortado", "AbortError")), 10);
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(calls()).toBe(1);
  });
});
