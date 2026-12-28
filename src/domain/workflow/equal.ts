const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Structural equality for JSON data; key order does not matter. */
export function isEqualJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && isEqualJson(a[key], b[key]))
  );
}

/**
 * The path of the only value that differs, or null when nothing differs or more
 * than one thing does (including a row being added or removed).
 */
export function singleChangePath(before: unknown, after: unknown): string | null {
  if (isEqualJson(before, after)) return null;
  if (!isObject(before) || !isObject(after)) return "";

  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  if (Array.isArray(before) && Array.isArray(after) && before.length !== after.length) return null;
  const changed = [...keys].filter((key) => !isEqualJson(before[key], after[key]));
  if (changed.length !== 1) return null;

  const [key] = changed as [string];
  const rest = singleChangePath(before[key], after[key]);
  return rest === null ? null : [key, rest].filter(Boolean).join(".");
}
