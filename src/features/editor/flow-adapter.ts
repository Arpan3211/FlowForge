import type { Edge, Node } from "@xyflow/react";
import type { Position } from "@/domain/workflow/commands";
import type { Size } from "@/domain/workflow/layout";
import type { WorkflowEdge, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";

export type FlowNode = Node<Record<string, never>, "workflow">;

const NO_DATA: Record<string, never> = {};

interface NodeView {
  selected: ReadonlySet<string>;
  dragPositions: ReadonlyMap<string, Position>;
  sizes: ReadonlyMap<string, Size>;
}

/**
 * React Flow re-processes only the nodes whose object changed, so unchanged
 * nodes must keep their identity. Node content is not copied here: each node
 * component reads it from the store by id.
 */
export function createNodeAdapter() {
  let cache = new Map<string, FlowNode>();

  return (nodes: WorkflowGraph["nodes"], view: NodeView): FlowNode[] => {
    const next = new Map<string, FlowNode>();
    for (const node of Object.values(nodes) as WorkflowNode[]) {
      const position = view.dragPositions.get(node.id) ?? node.position;
      const selected = view.selected.has(node.id);
      const measured = view.sizes.get(node.id);
      const old = cache.get(node.id);
      const unchanged =
        old &&
        old.position === position &&
        old.selected === selected &&
        old.measured === measured &&
        old.ariaLabel === node.name;

      next.set(
        node.id,
        unchanged
          ? old
          : {
              id: node.id,
              type: "workflow",
              data: NO_DATA,
              ariaLabel: node.name,
              position,
              selected,
              ...(measured && { measured }),
            },
      );
    }
    cache = next;
    return [...next.values()];
  };
}

export function createEdgeAdapter() {
  let cache = new Map<string, Edge>();

  return (
    edges: WorkflowGraph["edges"],
    selected: ReadonlySet<string>,
    nodes: WorkflowGraph["nodes"],
  ): Edge[] => {
    const next = new Map<string, Edge>();
    for (const edge of Object.values(edges) as WorkflowEdge[]) {
      const isSelected = selected.has(edge.id);
      const ariaLabel = `Connection from ${nodes[edge.source]?.name} to ${nodes[edge.target]?.name}`;
      const old = cache.get(edge.id);
      next.set(
        edge.id,
        old?.selected === isSelected && old.ariaLabel === ariaLabel
          ? old
          : {
              id: edge.id,
              source: edge.source,
              sourceHandle: edge.sourcePort,
              target: edge.target,
              selected: isSelected,
              ariaLabel,
            },
      );
    }
    cache = next;
    return [...next.values()];
  };
}
