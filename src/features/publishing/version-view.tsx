"use client";

import { Background, Controls, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ListMessage } from "@/components/list-message";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VersionNotFoundError } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import type { Version } from "@/domain/workflow/types";
import { createEdgeAdapter, createNodeAdapter } from "@/features/editor/flow-adapter";
import { createEditorStore } from "@/features/editor/store";
import { EditorStoreContext, useEditor } from "@/features/editor/store-context";
import { WorkflowNodeView } from "@/features/editor/workflow-node";
import { nodeRegistry } from "@/nodes/registry";
import { ReadOnlySettings } from "./read-only-settings";

const nodeTypes = { workflow: WorkflowNodeView };
const NO_DRAG = new Map();

type State =
  | { status: "loading" | "missing" | "damaged" }
  | { status: "ready"; version: Version };

export function VersionView({ workflowId, version }: { workflowId: string; version: number }) {
  const repository = useRepository();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    repository.getVersion(workflowId, version).then(
      (found) => active && setState({ status: "ready", version: found }),
      (error: unknown) =>
        active &&
        setState({ status: error instanceof VersionNotFoundError ? "missing" : "damaged" }),
    );
    return () => {
      active = false;
    };
  }, [repository, workflowId, version]);

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
        <Button asChild variant="ghost" size="sm">
          <Link href={`/workflows/${workflowId}`}>
            <ArrowLeft /> Back to the draft
          </Link>
        </Button>
        {state.status === "ready" && (
          <>
            <h1 className="min-w-0 truncate font-semibold">
              {state.version.name}, version {state.version.version}
            </h1>
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <Lock aria-hidden className="size-4" /> Read-only
            </p>
          </>
        )}
      </header>
      {state.status === "loading" && (
        <div role="status" aria-label="Loading version" className="p-4">
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {state.status === "missing" && (
        <ListMessage title="Version not found" description="It may have been deleted." />
      )}
      {state.status === "damaged" && (
        <ListMessage title="This version cannot be read" description="Its saved data is damaged." />
      )}
      {state.status === "ready" && <Published version={state.version} />}
    </main>
  );
}

function Published({ version }: { version: Version }) {
  // A store of its own lets the editor's node cards be reused. Nothing saves it.
  const [store] = useState(() =>
    createEditorStore({ graph: version.graph, catalog: nodeRegistry }),
  );
  return (
    <EditorStoreContext value={store}>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <ReadOnlyCanvas />
        </div>
        <ReadOnlySettings />
      </div>
    </EditorStoreContext>
  );
}

function ReadOnlyCanvas() {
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
  const edges = useMemo(() => toEdges(graph.edges, new Set()), [toEdges, graph]);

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
      minZoom={0.1}
      fitView
      fitViewOptions={{ maxZoom: 1 }}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
