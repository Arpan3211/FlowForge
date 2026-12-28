const MAX_LENGTH = 100;

/** "Report" becomes "Report (copy)", then "Report (copy 2)" and so on. */
export function copyName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = name.replace(/ \(copy(?: \d+)?\)$/, "");

  for (let n = 1; ; n++) {
    const suffix = n === 1 ? " (copy)" : ` (copy ${n})`;
    const candidate = base.slice(0, MAX_LENGTH - suffix.length).trimEnd() + suffix;
    if (!used.has(candidate)) return candidate;
  }
}
