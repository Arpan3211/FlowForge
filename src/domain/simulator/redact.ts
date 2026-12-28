import { isSensitiveEntry, isSensitiveHeader, MASK } from "@/domain/workflow/headers";
import type { Json } from "@/domain/workflow/types";

/** Shorter values are too common to search for without wrecking the log. */
const MIN_SECRET = 4;
const SCHEME = /^(bearer|basic|token|apikey)\s+/i;

/** An object or list written as JSON text, such as a mock response. */
function parseContainer(text: string): Json | undefined {
  if (!/^\s*[[{]/.test(text)) return undefined;
  try {
    return JSON.parse(text) as Json;
  } catch {
    return undefined;
  }
}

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

  /** Whether a value under a sensitive name has anything in it to hide. */
  const hides = (value: Json) => value !== null && value !== "" && typeof value !== "boolean";

  /**
   * Notes every value found under a sensitive name, at any depth, including
   * inside JSON text. Run before masking, so that a copy appearing earlier in
   * the same data is caught too.
   */
  function collect(value: Json): void {
    if (typeof value === "string") {
      const parsed = parseContainer(value);
      if (parsed !== undefined) collect(parsed);
    } else if (Array.isArray(value)) value.forEach(collect);
    else if (isRecord(value)) {
      for (const [key, child] of Object.entries(value)) {
        const named = isSensitiveHeader(key) || (key === "value" && isSensitiveEntry(value));
        if (named) addSecret(child);
        else collect(child);
      }
    }
  }

  /** Templates are not values; what they resolve to is noted when it appears. */
  function addSecret(value: Json): void {
    if (typeof value === "string" && value.includes("{{")) return;
    if (typeof value === "boolean") return;
    add(value);
  }

  function mask(value: Json): Json {
    if (typeof value === "string") return text(value);
    if (typeof value === "number") return secrets.has(String(value)) ? MASK : value;
    if (Array.isArray(value)) return value.map(mask);
    if (!isRecord(value)) return value;

    return Object.fromEntries(
      Object.entries(value).map(([key, child]): [string, Json] => {
        const named = isSensitiveHeader(key) || (key === "value" && isSensitiveEntry(value));
        return [key, named && hides(child) ? MASK : mask(child)];
      }),
    );
  }

  /** Returns a masked copy; the value itself is never changed. */
  function redact(value: Json): Json {
    collect(value);
    return mask(value);
  }

  return { add, collect, redact, redactText: text };
}

export type Redactor = ReturnType<typeof createRedactor>;
