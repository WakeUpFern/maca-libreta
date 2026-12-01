export const RATE_LIMIT_WAITS_MS = [20_000, 40_000] as const;
export const MAX_WAIT_MS = 65_000;
const SERVER_ERROR_WAIT_MS = 2_000;
const SERVER_ERRORS = new Set([500, 502, 503, 504]);

type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

/** Receptor mutable para que quien crea el modelo avise al turno de cada espera por límite. */
export type RateWaitSink = { listener?: (ms: number) => void };

export function retryAfterMs(headers: Headers, now: number = Date.now()): number | null {
  const ms = headers.get("retry-after-ms")?.trim();
  if (ms && /^\d+(\.\d+)?$/.test(ms)) return Math.ceil(Number(ms));
  const value = headers.get("retry-after")?.trim();
  if (!value) return null;
  if (/^\d+(\.\d+)?$/.test(value)) return Math.ceil(Number(value) * 1000);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - now);
}

const defaultSleep: Sleep = (ms, signal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

async function discard(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // el cuerpo ya estaba consumido o cerrado
  }
}

export function rateLimitedFetch(
  base: typeof fetch,
  opts: { onWait?: (ms: number, attempt: number) => void; sleep?: Sleep },
): typeof fetch {
  const sleep = opts.sleep ?? defaultSleep;
  return async (input, init) => {
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined) ?? undefined;
    let rateRetries = 0;
    let serverRetried = false;
    for (;;) {
      const response = await base(input, init);
      let wait: number;
      if (response.status === 429 && rateRetries < RATE_LIMIT_WAITS_MS.length) {
        wait = Math.min(retryAfterMs(response.headers) ?? RATE_LIMIT_WAITS_MS[rateRetries] ?? MAX_WAIT_MS, MAX_WAIT_MS);
        await discard(response);
        opts.onWait?.(wait, rateRetries);
        rateRetries++;
      } else if (SERVER_ERRORS.has(response.status) && !serverRetried) {
        serverRetried = true;
        wait = SERVER_ERROR_WAIT_MS;
        await discard(response);
      } else {
        return response;
      }
      await sleep(wait, signal);
      if (signal?.aborted) throw signal.reason;
    }
  };
}
