import type { NodeCatalog } from "./catalog";
import type { NodeId, WorkflowEdge, WorkflowGraph } from "./types";

export type NewConnection = Pick<WorkflowEdge, "source" | "sourcePort" | "target">;

export type ConnectionCheck = { ok: true } | { ok: false; reason: string };

const blocked = (reason: string): ConnectionCheck => ({ ok: false, reason });

/** Identifies a connection by its ends, ignoring the edge id. */
export const connectionSignature = ({ source, sourcePort, target }: NewConnection) =>
  JSON.stringify([source, sourcePort, target]);

/** True when `to` can be reached by following edges from `from`. */
function reaches(graph: WorkflowGraph, from: NodeId, to: NodeId): boolean {
  const next = new Map<NodeId, NodeId[]>();
  for (const { source, target } of Object.values(graph.edges)) {
    const targets = next.get(source);
    if (targets) targets.push(target);
    else next.set(source, [target]);
  }

  const seen = new Set([from]);
  const pending = [from];
  let current = pending.pop();
  while (current !== undefined) {
    if (current === to) return true;
    for (const target of next.get(current) ?? []) {
      if (!seen.has(target)) {
        seen.add(target);
        pending.push(target);
      }
    }
    current = pending.pop();
  }
  return false;
}

/** The rules that depend only on the two ends and their node types. */
function checkEnds(
  graph: WorkflowGraph,
  catalog: NodeCatalog,
  { source, sourcePort, target }: NewConnection,
): ConnectionCheck {
  const from = graph.nodes[source];
  const to = graph.nodes[target];
  if (!from || !to) return blocked("Both nodes must exist.");
  if (source === target) return blocked("A node cannot connect to itself.");
  if (!catalog.get(from.type)?.outputs.includes(sourcePort)) {
    return blocked(`“${from.name}” has no such output.`);
  }
  if (!catalog.get(to.type)?.hasInput) return blocked(`“${to.name}” cannot have an input.`);
  return { ok: true };
}

/** Whether the editor may add this connection. */
export function checkConnection(
  graph: WorkflowGraph,
  catalog: NodeCatalog,
  connection: NewConnection,
): ConnectionCheck {
  const ends = checkEnds(graph, catalog, connection);
  if (!ends.ok) return ends;

  const signature = connectionSignature(connection);
  if (Object.values(graph.edges).some((edge) => connectionSignature(edge) === signature)) {
    return blocked("These are already connected.");
  }
  if (reaches(graph, connection.target, connection.source)) {
    return blocked("That connection would create a loop.");
  }
  return { ok: true };
}

/**
 * For data from outside the editor. The graph schema already rules out loops and
 * duplicates; this adds what needs the node types. Returns the first problem.
 */
export function findTypeProblem(graph: WorkflowGraph, catalog: NodeCatalog): string | null {
  for (const node of Object.values(graph.nodes)) {
    if (!catalog.has(node.type)) return `Unknown node type “${node.type}”.`;
  }
  for (const edge of Object.values(graph.edges)) {
    const check = checkEnds(graph, catalog, edge);
    if (!check.ok) return check.reason;
  }
  return null;
}

/** Every node this output may be connected to, for choosing without a pointer. */
export function connectableTargets(
  graph: WorkflowGraph,
  catalog: NodeCatalog,
  source: NodeId,
  sourcePort: string,
): NodeId[] {
  const incoming = new Map<NodeId, NodeId[]>();
  const connected = new Set<NodeId>();
  for (const edge of Object.values(graph.edges)) {
    incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge.source]);
    if (edge.source === source && edge.sourcePort === sourcePort) connected.add(edge.target);
  }
  // Connecting back to an ancestor would close a loop. Found once, not per node.
  const ancestors = new Set([source]);
  for (const id of ancestors) {
    for (const parent of incoming.get(id) ?? []) ancestors.add(parent);
  }
  return (Object.keys(graph.nodes) as NodeId[]).filter(
    (target) =>
      !ancestors.has(target) &&
      !connected.has(target) &&
      checkEnds(graph, catalog, { source, sourcePort, target }).ok,
  );
}
