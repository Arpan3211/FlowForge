import type { Json } from "@/domain/workflow/types";
import { BLOCKED_NAMES } from "./limits";

const PLAIN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** `.name`, `[0]` or `["odd name"]`, as it is written after a value. */
export function accessor(key: string | number): string {
  if (typeof key === "number") return `[${key}]`;
  return PLAIN.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
}

/** The children an expression may reach. */
export function childrenOf(value: Json): [string | number, Json][] {
  if (Array.isArray(value)) return value.map((child, index) => [index, child]);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).filter(([key]) => !BLOCKED_NAMES.has(key)) as [string, Json][];
}

export interface DataPath {
  path: string;
  value: Json;
}

/** The value itself and what is inside it, bounded in depth and number. */
export function listPaths(root: string, value: Json, maxDepth = 4, maxCount = 60): DataPath[] {
  const found: DataPath[] = [];
  const walk = (path: string, current: Json, depth: number) => {
    if (found.length >= maxCount) return;
    found.push({ path, value: current });
    if (depth >= maxDepth) return;
    // For a list, the first entry is enough to show its shape.
    const children = childrenOf(current).slice(0, Array.isArray(current) ? 1 : undefined);
    for (const [key, child] of children) walk(path + accessor(key), child, depth + 1);
  };
  walk(root, value, 0);
  return found;
}
