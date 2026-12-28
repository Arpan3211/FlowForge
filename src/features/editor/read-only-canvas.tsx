"use client";

import { Background, Controls, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { memo, useMemo, useState } from "react";
import { createEdgeAdapter, createNodeAdapter } from "./flow-adapter";
import { useEditor } from "./store-context";
import { WorkflowNodeView } from "./workflow-node";

const nodeTypes = { workflow: WorkflowNodeView };
const NO_DRAG = new Map();
const LABELS = { "node.a11yDescription.default": "Press Enter or Space to select this node." };

/** A graph that can be selected and panned, but not changed. */
export const ReadOnlyCanvas = memo(function ReadOnlyCanvas() {
  const graph = useEditor((state) => state.graph);
  const selected = useEditor((state) => state.selectedNodes);
  const sizes = useEditor((state) => state.sizes);
  const onNodesChange = useEditor((state) => state.onNodesChange);
  const [toNodes] = useState(createNodeAdapter);
  const [toEdges] = useState(createEdgeAdapter);
  const nodes = useMemo(
    () => toNodes(graph.nodes, { selected, sizes, dragPositions: NO_DRAG }),
    [toNodes, graph, selected, sizes],
  );
  const edges = useMemo(() => toEdges(graph.edges, new Set(), graph.nodes), [toEdges, graph]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      // Selection and sizes only; dragging is off, so nothing moves.
      onNodesChange={onNodesChange}
      nodesDraggable={false}
      nodesConnectable={false}
      deleteKeyCode={null}
      edgesFocusable={false}
      // The default text offers moving and deleting, which are off here.
      ariaLabelConfig={LABELS}
      minZoom={0.1}
      fitView
      fitViewOptions={{ maxZoom: 1 }}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
});
