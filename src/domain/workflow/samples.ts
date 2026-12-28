import type { Scope } from "@/domain/expressions/evaluate";
import { evaluateTemplate } from "@/domain/expressions/template";
import { upstreamOrder } from "./analysis";
import type { NodeCatalog } from "./catalog";
import type { Json, NodeId, WorkflowGraph, WorkflowNode } from "./types";

/**
 * Sample data for editing: each node's override, or a default derived from its
 * settings. Nothing here comes from a run.
 */
function sampleAll(graph: WorkflowGraph, catalog: NodeCatalog, order: NodeId[]) {
  const byKey = new Map<string, Json>();
  const byId = new Map<NodeId, Json>();

  for (const id of order) {
    const node = graph.nodes[id] as WorkflowNode | undefined;
    if (!node) continue;
    const resolve = (text: string): Json => {
      const result = evaluateTemplate(text, { nodes: byKey });
      return result.ok ? result.value : null;
    };
    const value =
      node.sampleOutput ?? catalog.get(node.type)?.sample?.(node.config, resolve) ?? {};
    byId.set(id, value);
    byKey.set(node.key, value);
  }
  return { byKey, byId };
}

/** The sample outputs an expression on this node can see. */
export function sampleScope(graph: WorkflowGraph, catalog: NodeCatalog, id: NodeId): Scope {
  const order = upstreamOrder(graph, id).filter((other) => other !== id);
  return { nodes: sampleAll(graph, catalog, order).byKey };
}

export function defaultSample(graph: WorkflowGraph, catalog: NodeCatalog, id: NodeId): Json {
  const node = graph.nodes[id];
  if (!node) return {};
  const plain = { ...node };
  delete plain.sampleOutput;
  const without = { ...graph, nodes: { ...graph.nodes, [id]: plain } };
  return sampleAll(without, catalog, upstreamOrder(without, id)).byId.get(id) ?? {};
}
