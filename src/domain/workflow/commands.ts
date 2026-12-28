import { isEqualJson } from "./equal";
import type { EdgeId, NodeId, WorkflowEdge, WorkflowGraph, WorkflowNode } from "./types";

export type Position = WorkflowNode["position"];
export type NodePatch = Partial<Pick<WorkflowNode, "name" | "config" | "policy" | "sampleOutput">>;

/** Every edit is plain data, so it can be tested, merged and inverted. */
export type Command =
  | { type: "addElements"; nodes: WorkflowNode[]; edges: WorkflowEdge[] }
  | { type: "removeElements"; nodeIds: NodeId[]; edgeIds: EdgeId[] }
  | { type: "moveNodes"; positions: Record<NodeId, Position> }
  | { type: "updateNode"; id: NodeId; patch: NodePatch }
  /** Used to restore a published version. */
  | { type: "replaceGraph"; graph: WorkflowGraph };

export interface Applied {
  /** The same object as the input when nothing changed. */
  graph: WorkflowGraph;
  inverse: Command;
}

function addElements(graph: WorkflowGraph, nodes: WorkflowNode[], edges: WorkflowEdge[]): Applied {
  const next = { nodes: { ...graph.nodes }, edges: { ...graph.edges } };
  for (const node of nodes) next.nodes[node.id] = node;
  for (const edge of edges) next.edges[edge.id] = edge;

  return {
    graph: nodes.length || edges.length ? next : graph,
    inverse: {
      type: "removeElements",
      nodeIds: nodes.map((node) => node.id),
      edgeIds: edges.map((edge) => edge.id),
    },
  };
}

function removeElements(graph: WorkflowGraph, nodeIds: NodeId[], edgeIds: EdgeId[]): Applied {
  const removedNodes = nodeIds.flatMap((id) => graph.nodes[id] ?? []);
  const goneNodes = new Set(removedNodes.map((node) => node.id));
  const chosenEdges = new Set(edgeIds);
  // Removing a node takes its connections with it.
  const removedEdges = Object.values(graph.edges).filter(
    (edge) => chosenEdges.has(edge.id) || goneNodes.has(edge.source) || goneNodes.has(edge.target),
  );

  const next = { nodes: { ...graph.nodes }, edges: { ...graph.edges } };
  for (const node of removedNodes) delete next.nodes[node.id];
  for (const edge of removedEdges) delete next.edges[edge.id];

  return {
    graph: removedNodes.length || removedEdges.length ? next : graph,
    inverse: { type: "addElements", nodes: removedNodes, edges: removedEdges },
  };
}

function moveNodes(graph: WorkflowGraph, positions: Record<NodeId, Position>): Applied {
  const nodes = { ...graph.nodes };
  const previous: Record<NodeId, Position> = {};
  let changed = false;

  for (const [id, position] of Object.entries(positions) as [NodeId, Position][]) {
    const node = graph.nodes[id];
    if (!node || (node.position.x === position.x && node.position.y === position.y)) continue;
    previous[id] = node.position;
    nodes[id] = { ...node, position };
    changed = true;
  }

  return {
    graph: changed ? { nodes, edges: graph.edges } : graph,
    inverse: { type: "moveNodes", positions: previous },
  };
}

function updateNode(graph: WorkflowGraph, id: NodeId, patch: NodePatch): Applied {
  const node = graph.nodes[id];
  const changed = node
    ? (Object.keys(patch) as (keyof NodePatch)[]).filter(
        (key) => !isEqualJson(node[key], patch[key]),
      )
    : [];
  if (!node || changed.length === 0) {
    return { graph, inverse: { type: "updateNode", id, patch: {} } };
  }

  // Untouched parts keep their identity, which subscribers rely on.
  const pick = (source: NodePatch) =>
    Object.fromEntries(changed.map((key) => [key, source[key]])) as NodePatch;
  const next = { ...node, ...pick(patch) };
  // "No override" means no key at all.
  if (next.sampleOutput === undefined) delete next.sampleOutput;
  return {
    graph: { nodes: { ...graph.nodes, [id]: next }, edges: graph.edges },
    inverse: { type: "updateNode", id, patch: pick(node) },
  };
}

export function applyCommand(graph: WorkflowGraph, command: Command): Applied {
  switch (command.type) {
    case "addElements":
      return addElements(graph, command.nodes, command.edges);
    case "removeElements":
      return removeElements(graph, command.nodeIds, command.edgeIds);
    case "moveNodes":
      return moveNodes(graph, command.positions);
    case "updateNode":
      return updateNode(graph, command.id, command.patch);
    case "replaceGraph":
      return { graph: command.graph, inverse: { type: "replaceGraph", graph } };
  }
}
