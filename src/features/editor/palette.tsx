"use client";

import { memo, type DragEvent } from "react";
import type { NodeDefinition } from "@/nodes/definition";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";

export const NODE_DRAG_TYPE = "application/flowforge-node";

const GROUPS = [
  { category: "trigger", title: "Triggers" },
  { category: "action", title: "Actions" },
  { category: "logic", title: "Logic" },
] as const;

const startDrag = (type: string) => (event: DragEvent) => {
  event.dataTransfer.setData(NODE_DRAG_TYPE, type);
  event.dataTransfer.effectAllowed = "copy";
};

/** Drag onto the canvas, or press Enter to add at the centre. */
export const Palette = memo(function Palette({
  onAdd,
}: {
  onAdd: (definition: NodeDefinition) => void;
}) {
  const entries = [...nodeRegistry.values()].map((definition) => ({
    definition,
    ui: nodeUi(definition.type),
  }));

  return (
    <nav aria-label="Node palette" className="w-52 shrink-0 overflow-y-auto border-r p-3">
      {GROUPS.map(({ category, title }) => (
        <section key={category} className="mb-4">
          <h2 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h2>
          <ul className="grid gap-1">
            {entries
              .filter(({ ui }) => ui.category === category)
              .map(({ definition, ui }) => (
                <li key={definition.type}>
                  <button
                    type="button"
                    draggable
                    onDragStart={startDrag(definition.type)}
                    onClick={() => onAdd(definition)}
                    title={ui.description}
                    className="flex w-full cursor-grab items-center gap-2 rounded-lg border bg-card px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <ui.icon aria-hidden className="size-4 text-muted-foreground" />
                    {ui.label}
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <p className="text-xs text-muted-foreground">
        HTTP, Email and Webhook are simulated. They never call a real service.
      </p>
    </nav>
  );
});
