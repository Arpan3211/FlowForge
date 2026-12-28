import type { Json } from "@/domain/workflow/types";
import type { Expr } from "./parser";
import { parseTemplate } from "./template";

export type NodeReference = Extract<Expr, { type: "node" }>;

function collect(expr: Expr, into: NodeReference[]): void {
  if (expr.type === "node") into.push(expr);
  else if (expr.type === "member") {
    collect(expr.object, into);
    collect(expr.property, into);
  } else if (expr.type === "unary") collect(expr.operand, into);
  else if (expr.type === "binary") {
    collect(expr.left, into);
    collect(expr.right, into);
  } else if (expr.type === "call") for (const arg of expr.args) collect(arg, into);
}

/** Every `nodes.<key>` in a template. Empty when it does not parse. */
export function findReferences(source: string): NodeReference[] {
  if (!source.includes("{{")) return [];
  const parsed = parseTemplate(source);
  const found: NodeReference[] = [];
  if (parsed.ok) {
    for (const part of parsed.value) if (typeof part === "object") collect(part, found);
  }
  return found;
}

/** Every string anywhere inside a config value. */
export function stringsIn(value: Json): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(stringsIn);
}

/** Renames node references, leaving all other text exactly as it was. */
export function renameReferences(source: string, renames: ReadonlyMap<string, string>): string {
  let result = source;
  // Right to left, so earlier positions stay valid.
  for (const ref of findReferences(source).reverse()) {
    const next = renames.get(ref.key);
    if (next === undefined) continue;
    const written = ref.quoted ? JSON.stringify(next) : next;
    result = result.slice(0, ref.keyStart) + written + result.slice(ref.keyEnd);
  }
  return result;
}

export function renameInValue(value: Json, renames: ReadonlyMap<string, string>): Json {
  if (typeof value === "string") return renameReferences(value, renames);
  if (Array.isArray(value)) return value.map((child) => renameInValue(child, renames));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, renameInValue(child, renames)]),
  );
}
