const MIN_SECRET_LENGTH = 8;
const REDACTED = "[redactado]";

/** Reemplaza el valor de cada variable *_API_KEY de env que aparezca en text. */
export function redact(text: string, env: Record<string, string | undefined> = process.env): string {
  let result = text;
  for (const [name, value] of Object.entries(env)) {
    if (!name.endsWith("_API_KEY")) continue;
    if (value === undefined || value.length < MIN_SECRET_LENGTH) continue;
    result = result.split(value).join(REDACTED);
  }
  return result;
}

function write(level: "info" | "error", msg: string, data: unknown): void {
  const line = JSON.stringify(data === undefined ? { level, msg } : { level, msg, data });
  process.stderr.write(`${redact(line)}\n`);
}

export const log = {
  info(msg: string, data?: unknown): void {
    write("info", msg, data);
  },
  error(msg: string, data?: unknown): void {
    write("error", msg, data);
  },
};
