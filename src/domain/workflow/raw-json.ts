type Task = { text: string } | { value: unknown } | { leave: object };

/**
 * JSON for data that failed validation, used to rescue it. Unlike
 * JSON.stringify it survives any depth, cycles and BigInt.
 */
export function stringifyRaw(
  input: unknown,
  /** Array entries to leave out. */
  omit: (entry: unknown) => boolean = () => false,
): string {
  const out: string[] = [];
  const open = new Set<object>();
  const tasks: Task[] = [{ value: input }];
  let task = tasks.pop();

  while (task) {
    if ("text" in task) out.push(task.text);
    else if ("leave" in task) open.delete(task.leave);
    else {
      const value = task.value instanceof Date ? task.value.toJSON() : task.value;
      if (typeof value === "bigint") out.push(JSON.stringify(String(value)));
      else if (typeof value !== "object" || value === null) {
        out.push(JSON.stringify(value) ?? "null");
      } else if (open.has(value)) out.push('"[circular]"');
      else {
        open.add(value);
        const isArray = Array.isArray(value);
        const entries: [string, unknown][] = Object.entries(value).filter(
          ([, child]) => !(isArray && omit(child)),
        );
        out.push(isArray ? "[" : "{");
        // Pushed in reverse, because the stack pops the last one first.
        tasks.push({ leave: value }, { text: isArray ? "]" : "}" });
        for (let i = entries.length - 1; i >= 0; i--) {
          const [key, child] = entries[i]!;
          tasks.push({ value: child });
          if (!isArray) tasks.push({ text: `${JSON.stringify(key)}:` });
          if (i > 0) tasks.push({ text: "," });
        }
      }
    }
    task = tasks.pop();
  }
  return out.join("");
}
