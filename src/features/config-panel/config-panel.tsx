"use client";

import { useEditor } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { NodeForm } from "./node-form";

export function ConfigPanel() {
  // An id, so the panel ignores changes to every other node.
  const id = useEditor((state) =>
    state.selectedNodes.size === 1 ? [...state.selectedNodes][0] : undefined,
  );
  const node = useEditor((state) => (id ? state.graph.nodes[id] : undefined));
  const definition = node && nodeRegistry.get(node.type);

  return (
    <aside
      data-config-panel
      aria-label="Node settings"
      className="w-80 shrink-0 overflow-y-auto border-l p-3"
    >
      {node && definition ? (
        // Keyed so that each node gets a fresh form.
        <NodeForm key={node.id} node={node} definition={definition} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {node ? "This node type is not supported." : "Select one node to edit its settings."}
        </p>
      )}
    </aside>
  );
}
