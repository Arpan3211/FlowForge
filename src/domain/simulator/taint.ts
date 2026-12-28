import type { Expr } from "@/domain/expressions/parser";
import { stringsIn } from "@/domain/expressions/references";
import { parseTemplate } from "@/domain/expressions/template";
import type { NodeCatalog } from "@/domain/workflow/catalog";
import { isSensitiveEntry } from "@/domain/workflow/headers";
import type { Json, NodeId, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";

export interface DataRef {
  key: string;
  path: string[];
}

function collect(expr: Expr, into: DataRef[]): void {
  // Follow `a.b[0]` down to the node it starts at.
  const path: string[] = [];
  let at = expr;
  while (at.type === "member") {
    if (at.property.type === "literal") path.unshift(String(at.property.value));
    else {
      // A computed step: everything below this point may be the secret.
      path.length = 0;
      collect(at.property, into);
    }
    at = at.object;
  }
  if (at.type === "node") into.push({ key: at.key, path });
  else if (at.type === "unary") collect(at.operand, into);
  else if (at.type === "binary") {
    collect(at.left, into);
    collect(at.right, into);
  } else if (at.type === "call") for (const arg of at.args) collect(arg, into);
}

export function dataRefs(text: string): DataRef[] {
  const parsed = parseTemplate(text);
  const found: DataRef[] = [];
  if (parsed.ok) {
    for (const part of parsed.value) if (typeof part === "object") collect(part, found);
  }
  return found;
}

const isRow = (row: Json): row is { name: string; value: string } =>
  typeof row === "object" && row !== null && !Array.isArray(row) && typeof row.name === "string";

/** The texts that can end up in `field` of a node's output. */
function sourcesOf(node: WorkflowNode, field: string | undefined, literal: ReadonlySet<string>) {
  const entries = Object.entries(node.config).filter(([key]) => !literal.has(key));
  // A transform builds each output field from the row of that name.
  for (const [, value] of entries) {
    const row = Array.isArray(value)
      ? value.filter(isRow).find((item) => item.name === field)
      : undefined;
    if (row) return stringsIn(row.value);
  }
  return entries.flatMap(([, value]) => stringsIn(value));
}

/**
 * Which parts of which outputs end up in a sensitive header, found before the
 * run so that they are masked as soon as they are produced.
 */
export function taintedOutputs(graph: WorkflowGraph, catalog: NodeCatalog) {
  const nodes = Object.values(graph.nodes) as WorkflowNode[];
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const queue: DataRef[] = nodes.flatMap((node) =>
    (catalog.get(node.type)?.headerKeys ?? []).flatMap((key) => {
      const rows = node.config[key];
      if (!Array.isArray(rows)) return [];
      return rows
        .filter((row) => isSensitiveEntry(row))
        .flatMap((row) => stringsIn(row).flatMap(dataRefs));
    }),
  );

  const tainted = new Map<NodeId, string[][]>();
  const followed = new Set<string>();
  // The queue grows while it is walked.
  for (const { key, path } of queue) {
    const node = byKey.get(key);
    if (!node) continue;
    const paths = tainted.get(node.id) ?? [];
    paths.push(path);
    tainted.set(node.id, paths);

    const visit = JSON.stringify([node.id, path[0] ?? null]);
    if (followed.has(visit)) continue;
    followed.add(visit);
    const literal = new Set(catalog.get(node.type)?.literalKeys);
    queue.push(...sourcesOf(node, path[0], literal).flatMap(dataRefs));
  }
  return tainted;
}

/** The value at a path, reading own properties only. */
export function valueAt(value: Json, path: readonly string[]): Json | undefined {
  let current: Json | undefined = value;
  for (const step of path) {
    if (typeof current !== "object" || current === null || !Object.hasOwn(current, step)) {
      return undefined;
    }
    current = (current as Record<string, Json>)[step];
  }
  return current;
}
