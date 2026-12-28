import { Graph, layout } from "@dagrejs/dagre";
import type { Position } from "./commands";
import type { NodeId, WorkflowGraph } from "./types";

export interface Size {
  width: number;
  height: number;
}

export const DEFAULT_NODE_SIZE: Size = { width: 208, height: 64 };

/** Left-to-right layered layout. Returns each node's top-left corner. */
export function layoutGraph(
  graph: WorkflowGraph,
  sizes: ReadonlyMap<string, Size> = new Map(),
): Record<NodeId, Position> {
  const dagre = new Graph();
  dagre.setGraph({ rankdir: "LR", nodesep: 48, ranksep: 96 });
  dagre.setDefaultEdgeLabel(() => ({}));

  const nodes = Object.values(graph.nodes);
  for (const { id } of nodes) dagre.setNode(id, { ...(sizes.get(id) ?? DEFAULT_NODE_SIZE) });
  for (const { source, target } of Object.values(graph.edges)) dagre.setEdge(source, target);
  layout(dagre);

  // dagre reports centres; the canvas positions corners.
  return Object.fromEntries(
    nodes.map(({ id }) => {
      const { x = 0, y = 0, width = 0, height = 0 } = dagre.node(id);
      return [id, { x: Math.round(x - width / 2), y: Math.round(y - height / 2) }];
    }),
  );
}

/** The first spot at or below `start` where a new node overlaps no other. */
export function freePosition(graph: WorkflowGraph, start: Position): Position {
  const { width, height } = DEFAULT_NODE_SIZE;
  const nodes = Object.values(graph.nodes);
  const overlaps = ({ x, y }: Position) =>
    nodes.some((n) => Math.abs(n.position.x - x) < width && Math.abs(n.position.y - y) < height);

  const spot = { ...start };
  while (overlaps(spot)) spot.y += height + 24;
  return spot;
}
