import { findReferences, stringsIn } from "@/domain/expressions/references";
import { mightBeSkipped, upstreamOrder } from "./analysis";
import type { NodeCatalog } from "./catalog";
import type { NodeId, WorkflowGraph, WorkflowNode } from "./types";

/** Keys any expression points at, including ones whose node is gone. */
export const referencedKeys = (graph: WorkflowGraph): Set<string> =>
  new Set(
    (Object.values(graph.nodes) as WorkflowNode[])
      .flatMap((node) => stringsIn(node.config))
      .flatMap((text) => findReferences(text).map((ref) => ref.key)),
  );

/** What is wrong with the node references in one field of one node. */
export function referenceWarnings(
  graph: WorkflowGraph,
  catalog: NodeCatalog,
  nodeId: NodeId,
  text: string,
): string[] {
  const keys = new Set(findReferences(text).map((ref) => ref.key));
  if (keys.size === 0) return [];
  const upstream = new Set(upstreamOrder(graph, nodeId));
  const nodes = Object.values(graph.nodes) as WorkflowNode[];

  return [...keys].flatMap((key) => {
    const source = nodes.find((node) => node.key === key);
    if (!source) return [`No node has the key "${key}". It may have been deleted.`];
    if (source.id === nodeId || !upstream.has(source.id)) {
      return [`"${source.name}" does not run before this node.`];
    }
    if (mightBeSkipped(graph, catalog, source.id, nodeId)) {
      return [`"${source.name}" might be skipped when this node runs.`];
    }
    return [];
  });
}
