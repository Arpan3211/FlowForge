/**
 * True when `value` nests deeper than `limit`. Uses its own stack, so it is safe
 * on input that would overflow a recursive walk.
 */
export function exceedsDepth(value: unknown, limit: number): boolean {
  const pending: [unknown, number][] = [[value, 0]];
  let next = pending.pop();

  while (next) {
    const [current, depth] = next;
    if (typeof current === "object" && current !== null) {
      if (depth >= limit) return true;
      for (const child of Object.values(current)) pending.push([child, depth + 1]);
    }
    next = pending.pop();
  }
  return false;
}
