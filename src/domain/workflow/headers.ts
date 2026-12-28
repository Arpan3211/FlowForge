import type { NodeCatalog } from "./catalog";
import type { WorkflowGraph, WorkflowNode } from "./types";

const SENSITIVE =
  /authorization|authentication|cookie|token|secret|passw(or)?d|passphrase|^pwd$|api[-_]?key|private[-_]?key|credential|session|signature|^(x-)?auth$/i;

export const MASK = "••••••••";

export const isSensitiveHeader = (name: unknown): boolean =>
  typeof name === "string" && SENSITIVE.test(name.trim());

/** True for a `{ name, value }` entry whose value must not leave the app. */
export const isSensitiveEntry = (entry: unknown): boolean =>
  typeof entry === "object" && entry !== null && "name" in entry && isSensitiveHeader(entry.name);

/** For showing or logging headers. */
export function maskHeaders<T extends { name: string; value: string }>(headers: readonly T[]): T[] {
  return headers.map((header) =>
    isSensitiveHeader(header.name) && header.value ? { ...header, value: MASK } : header,
  );
}

function stripNode(node: WorkflowNode, keys: readonly string[]) {
  let config = node.config;
  let removed = 0;
  for (const key of keys) {
    const list = config[key];
    if (!Array.isArray(list)) continue;
    const kept = list.filter((entry) => !isSensitiveEntry(entry));
    if (kept.length === list.length) continue;
    removed += list.length - kept.length;
    config = { ...config, [key]: kept };
  }
  return { node: removed ? { ...node, config } : node, removed };
}

/** Removes sensitive headers from anything that leaves the app. */
export function stripSensitiveHeaders(graph: WorkflowGraph, catalog: NodeCatalog) {
  let removed = 0;
  const nodes = Object.fromEntries(
    Object.entries(graph.nodes as Record<string, WorkflowNode>).map(([id, node]) => {
      // An unknown type is treated cautiously.
      const keys = catalog.get(node.type)?.headerKeys ?? (catalog.has(node.type) ? [] : ["headers"]);
      const result = stripNode(node, keys);
      removed += result.removed;
      return [id, result.node];
    }),
  );
  return { graph: { nodes, edges: graph.edges } as WorkflowGraph, removed };
}
