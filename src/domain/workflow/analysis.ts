import type { NodeCatalog } from "./catalog";
import type { NodeId, WorkflowEdge, WorkflowGraph } from "./types";

/** Beyond this many branch combinations, assume the worst. */
const MAX_OUTCOMES = 4096;

function incomingEdges(graph: WorkflowGraph): Map<NodeId, WorkflowEdge[]> {
  const incoming = new Map<NodeId, WorkflowEdge[]>();
  for (const edge of Object.values(graph.edges) as WorkflowEdge[]) {
    const list = incoming.get(edge.target);
    if (list) list.push(edge);
    else incoming.set(edge.target, [edge]);
  }
  return incoming;
}

/** `id` and everything before it, each node after all of its predecessors. */
export function upstreamOrder(graph: WorkflowGraph, id: NodeId): NodeId[] {
  const incoming = incomingEdges(graph);
  const order: NodeId[] = [];
  const seen = new Set<NodeId>([id]);
  const stack = [{ id, next: 0 }];
  let frame = stack.at(-1);

  // Iterative post-order, so long chains cannot overflow.
  while (frame) {
    const edge = incoming.get(frame.id)?.[frame.next++];
    if (!edge) {
      order.push(frame.id);
      stack.pop();
    } else if (!seen.has(edge.source)) {
      seen.add(edge.source);
      stack.push({ id: edge.source, next: 0 });
    }
    frame = stack.at(-1);
  }
  return order;
}

/**
 * True when some combination of branch choices runs `target` without running
 * `source`. It tries every combination, using the rule that a node runs if any
 * incoming edge is active.
 */
export function mightBeSkipped(
  graph: WorkflowGraph,
  catalog: NodeCatalog,
  source: NodeId,
  target: NodeId,
): boolean {
  const order = upstreamOrder(graph, target);
  const incoming = incomingEdges(graph);
  const branches = order.flatMap((id) => {
    const ports = catalog.get(graph.nodes[id]?.type ?? "")?.outputs ?? [];
    return ports.length > 1 ? [{ id, ports }] : [];
  });
  const outcomes = branches.reduce((total, branch) => total * branch.ports.length, 1);
  if (outcomes > MAX_OUTCOMES) return true;

  const chosen = new Map<NodeId, string>();
  for (let outcome = 0; outcome < outcomes; outcome++) {
    let rest = outcome;
    for (const { id, ports } of branches) {
      chosen.set(id, ports[rest % ports.length]!);
      rest = Math.floor(rest / ports.length);
    }
    const runs = new Set<NodeId>();
    for (const id of order) {
      const edges = incoming.get(id);
      const active = edges?.some(
        (edge) =>
          runs.has(edge.source) && (chosen.get(edge.source) ?? edge.sourcePort) === edge.sourcePort,
      );
      if (!edges || active) runs.add(id);
    }
    if (runs.has(target) && !runs.has(source)) return true;
  }
  return false;
}
