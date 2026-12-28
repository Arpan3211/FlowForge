import { isSensitiveEntry, isSensitiveHeader, MASK } from "@/domain/workflow/headers";
import type { Json } from "@/domain/workflow/types";

/** Shorter values are too common to search for without wrecking the log. */
const MIN_SECRET = 4;
const SCHEME = /^(bearer|basic|token|apikey)\s+/i;

const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Remembers secret values and removes them from anything that is logged. */
export function createRedactor() {
  const secrets = new Set<string>();
  /** Longest first, so a secret inside a longer one cannot leave a remainder. */
  let ordered: string[] = [];

  function remember(text: string) {
    if (text.trim().length < MIN_SECRET || secrets.has(text) || text === MASK) return;
    secrets.add(text);
    // The same value as it appears inside a JSON string.
    secrets.add(JSON.stringify(text).slice(1, -1));
    ordered = [...secrets].sort((a, b) => b.length - a.length);
  }

  /** Every text and number inside the value becomes a secret. */
  function add(value: Json): void {
    if (typeof value === "string") {
      remember(value);
      if (SCHEME.test(value)) remember(value.replace(SCHEME, ""));
    } else if (typeof value === "number") remember(String(value));
    else if (typeof value === "object" && value !== null) Object.values(value).forEach(add);
  }

  const text = (value: string) =>
    ordered.reduce((result, secret) => result.split(secret).join(MASK), value);

  /** Sensitive header entries and `headers` objects are masked by name too. */
  function redact(value: Json): Json {
    if (typeof value === "string") return text(value);
    if (typeof value === "number") return secrets.has(String(value)) ? MASK : value;
    if (Array.isArray(value)) return value.map(redact);
    if (!isRecord(value)) return value;

    const entries = Object.entries(value).map(([key, child]): [string, Json] => {
      if (key === "value" && isSensitiveEntry(value) && child !== "") return [key, MASK];
      if (key.toLowerCase() === "headers" && isRecord(child)) {
        const headers = Object.entries(child).map(([name, header]): [string, Json] => {
          if (!isSensitiveHeader(name)) return [name, redact(header)];
          add(header);
          return [name, MASK];
        });
        return [key, Object.fromEntries(headers)];
      }
      return [key, redact(child)];
    });
    return Object.fromEntries(entries);
  }

  return { add, redact, redactText: text };
}

export type Redactor = ReturnType<typeof createRedactor>;
