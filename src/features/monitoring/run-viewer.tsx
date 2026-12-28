"use client";

import { ReactFlowProvider } from "@xyflow/react";
import { useLayoutEffect, useState } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { RunState } from "@/domain/simulator/run-log";
import type { WorkflowGraph } from "@/domain/workflow/types";
import { ReadOnlyCanvas } from "@/features/editor/read-only-canvas";
import { createEditorStore } from "@/features/editor/store";
import { EditorStoreContext } from "@/features/editor/store-context";
import type { RunHandle } from "@/features/run/use-run";
import { nodeRegistry } from "@/nodes/registry";
import { Inspector } from "./inspector";
import { RunViewContext } from "./run-view-context";
import { Timeline } from "./timeline";

/** One run on its own snapshot graph, live or replayed. */
export function RunViewer({ run, graph }: { run: RunHandle; graph: WorkflowGraph }) {
  const length = useStore(run.progress, (state) => state.length);
  const [position, setPosition] = useState<number | null>(null);
  const [view] = useState(() => createStore<RunState>()(() => run.log.stateAt(length)));
  const [editor] = useState(() => createEditorStore({ graph, catalog: nodeRegistry }));

  // Before paint, so the slider and the cards never disagree.
  useLayoutEffect(() => {
    view.setState(run.log.stateAt(position ?? length), true);
  }, [run, view, position, length]);

  return (
    <RunViewContext value={view}>
      <EditorStoreContext value={editor}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <ReactFlowProvider>
              <ReadOnlyCanvas />
            </ReactFlowProvider>
          </div>
          <Timeline
            events={run.log.events}
            length={length}
            position={position}
            onChange={setPosition}
          />
        </div>
        <Inspector />
      </EditorStoreContext>
    </RunViewContext>
  );
}
