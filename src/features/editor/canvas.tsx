"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  ReactFlow,
  useReactFlow,
  type IsValidConnection,
  type OnConnect,
  type OnConnectEnd,
} from "@xyflow/react";
import { useCallback, useMemo, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { checkConnection, type NewConnection } from "@/domain/workflow/connections";
import type { NodeId } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";
import { createEdgeAdapter, createNodeAdapter } from "./flow-adapter";
import { NODE_DRAG_TYPE } from "./palette";
import { useEditor, useEditorStore } from "./store-context";
import { WorkflowNodeView } from "./workflow-node";

const nodeTypes = { workflow: WorkflowNodeView };
const fitViewOptions = { maxZoom: 1 };

const toConnection = (
  source: string,
  target: string,
  sourcePort: string | null | undefined,
): NewConnection => ({
  source: source as NodeId,
  target: target as NodeId,
  sourcePort: sourcePort ?? "out",
});

export function Canvas() {
  const store = useEditorStore();
  const graphNodes = useEditor((state) => state.graph.nodes);
  const graphEdges = useEditor((state) => state.graph.edges);
  const selectedNodes = useEditor((state) => state.selectedNodes);
  const selectedEdges = useEditor((state) => state.selectedEdges);
  const dragPositions = useEditor((state) => state.dragPositions);
  const sizes = useEditor((state) => state.sizes);
  const onNodesChange = useEditor((state) => state.onNodesChange);
  const onEdgesChange = useEditor((state) => state.onEdgesChange);
  const { screenToFlowPosition } = useReactFlow();

  const [toNodes] = useState(createNodeAdapter);
  const [toEdges] = useState(createEdgeAdapter);
  const nodes = useMemo(
    () => toNodes(graphNodes, { selected: selectedNodes, dragPositions, sizes }),
    [toNodes, graphNodes, selectedNodes, dragPositions, sizes],
  );
  const edges = useMemo(
    () => toEdges(graphEdges, selectedEdges, graphNodes),
    [toEdges, graphEdges, selectedEdges, graphNodes],
  );

  const isValidConnection: IsValidConnection = useCallback(
    ({ source, target, sourceHandle }) =>
      checkConnection(
        store.getState().graph,
        nodeRegistry,
        toConnection(source, target, sourceHandle),
      ).ok,
    [store],
  );

  const onConnect: OnConnect = useCallback(
    ({ source, target, sourceHandle }) => {
      store.getState().connect(toConnection(source, target, sourceHandle));
    },
    [store],
  );

  // A refused drop says why, instead of silently doing nothing.
  const onConnectEnd: OnConnectEnd = useCallback(
    (_, { isValid, fromNode, fromHandle, toNode, toHandle }) => {
      if (isValid !== false || !fromNode || !fromHandle || !toNode || !toHandle) return;
      if (fromHandle.type === toHandle.type) return;
      const [from, to, port] =
        fromHandle.type === "source"
          ? [fromNode, toNode, fromHandle.id]
          : [toNode, fromNode, toHandle.id];
      const check = checkConnection(
        store.getState().graph,
        nodeRegistry,
        toConnection(from.id, to.id, port),
      );
      if (!check.ok) toast.error(check.reason, { id: "connection" });
    },
    [store],
  );

  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes(NODE_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (event: DragEvent) => {
    const definition = nodeRegistry.get(event.dataTransfer.getData(NODE_DRAG_TYPE));
    if (!definition) return;
    event.preventDefault();
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    store.getState().addNode(definition, nodeUi(definition.type).label, position);
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      isValidConnection={isValidConnection}
      onConnect={onConnect}
      onConnectEnd={onConnectEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
      // Deleting goes through our commands so that it can be undone.
      deleteKeyCode={null}
      // Keyboard users make and remove connections in the settings panel, so
      // edges would only add tab stops.
      edgesFocusable={false}
      minZoom={0.1}
      fitView
      fitViewOptions={fitViewOptions}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
