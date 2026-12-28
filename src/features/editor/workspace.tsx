"use client";

import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DEFAULT_NODE_SIZE } from "@/domain/workflow/layout";
import { serializeWorkflow } from "@/domain/workflow/transfer";
import type { Workflow } from "@/domain/workflow/types";
import { downloadTextFile, toFileName } from "@/lib/download";
import type { NodeDefinition } from "@/nodes/definition";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";
import { Canvas } from "./canvas";
import { Palette } from "./palette";
import { SaveStatusBadge } from "./save-status";
import { createEditorStore } from "./store";
import { EditorStoreContext, useEditorStore } from "./store-context";
import { Toolbar } from "./toolbar";
import { useAutosave } from "./use-autosave";
import { useShortcuts } from "./use-shortcuts";

export function Workspace({ workflow }: { workflow: Workflow }) {
  const [store] = useState(() =>
    createEditorStore({ graph: workflow.draft.graph, catalog: nodeRegistry }),
  );
  return (
    <EditorStoreContext value={store}>
      <ReactFlowProvider>
        <EditorLayout workflow={workflow} />
      </ReactFlowProvider>
    </EditorStoreContext>
  );
}

function EditorLayout({ workflow }: { workflow: Workflow }) {
  const { id, name } = workflow.summary;
  const store = useEditorStore();
  const flow = useReactFlow();
  const canvas = useRef<HTMLDivElement>(null);
  const { status, flush } = useAutosave(id, workflow.draft.revision);

  const autoLayout = useCallback(() => {
    store.getState().autoLayout();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => void flow.fitView({ maxZoom: 1, duration: still ? 0 : 200 }));
  }, [store, flow]);
  useShortcuts({ save: flush, autoLayout });

  const addAtCentre = useCallback(
    (definition: NodeDefinition) => {
      const box = canvas.current?.getBoundingClientRect();
      if (!box) return;
      const centre = flow.screenToFlowPosition({
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
      });
      const position = {
        x: Math.round(centre.x - DEFAULT_NODE_SIZE.width / 2),
        y: Math.round(centre.y - DEFAULT_NODE_SIZE.height / 2),
      };
      // Step aside rather than hide an earlier node.
      const taken = Object.values(store.getState().graph.nodes);
      while (taken.some((n) => n.position.x === position.x && n.position.y === position.y)) {
        position.x += 32;
        position.y += 32;
      }
      store.getState().addNode(definition, nodeUi(definition.type).label, position);
    },
    [store, flow],
  );

  const download = () => {
    const { graph } = store.getState();
    const exportedAt = new Date().toISOString();
    const { text } = serializeWorkflow({ name, graph }, exportedAt, nodeRegistry);
    downloadTextFile(toFileName(name), text);
  };

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
        <Button asChild variant="ghost" size="icon">
          <Link href="/" aria-label="All workflows">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="min-w-0 truncate font-semibold">{name}</h1>
        <SaveStatusBadge status={status} onRetry={flush} onDownload={download} />
        <div className="ml-auto">
          <Toolbar onAutoLayout={autoLayout} />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <Palette onAdd={addAtCentre} />
        <div ref={canvas} className="min-w-0 flex-1">
          <Canvas />
        </div>
      </div>
    </main>
  );
}
