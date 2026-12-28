"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { memo, useContext } from "react";
import type { NodeId } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";
import { cn } from "@/lib/utils";
import type { FlowNode } from "./flow-adapter";
import { useEditor } from "./store-context";
import { issuesOf } from "@/features/validation/issues";
import { NodeBadge } from "@/features/validation/node-badge";
import { RunViewContext } from "@/features/monitoring/run-view-context";
import { RunBadge } from "@/features/monitoring/status-badge";

const FALLBACK_PORTS = ["out"];

/** Draws any node type from its registry entry. */
export const WorkflowNodeView = memo(function WorkflowNodeView({
  id,
  selected,
}: NodeProps<FlowNode>) {
  const node = useEditor((state) => state.graph.nodes[id as NodeId]);
  // A string, so a card re-renders only when its own counts change.
  const issues = useEditor((state) => issuesOf(state.graph).counts.get(id as NodeId));
  const running = useContext(RunViewContext) !== null;
  if (!node) return null;

  const definition = nodeRegistry.get(node.type);
  const ui = nodeUi(node.type);
  const outputs = definition?.outputs ?? FALLBACK_PORTS;

  return (
    <div
      className={cn(
        "relative flex min-h-16 w-52 items-center gap-3 rounded-xl border bg-card px-3 py-2 text-card-foreground shadow-sm",
        selected && "border-ring ring-3 ring-ring/50",
        outputs.length > 1 && "pr-12",
      )}
    >
      {(definition?.hasInput ?? true) && <Handle type="target" position={Position.Left} />}
      {/* A run view shows run status instead of editing issues. */}
      {running ? <RunBadge id={id as NodeId} /> : <NodeBadge counts={issues} />}
      <ui.icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{node.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {ui.label}
        </p>
      </div>
      {outputs.map((port, index) => {
        const top = `${((index + 1) * 100) / (outputs.length + 1)}%`;
        const label = ui.portLabels?.[port] ?? "Output";
        return (
          <div key={port}>
            {outputs.length > 1 && (
              <span
                className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground"
                style={{ top }}
              >
                {label}
              </span>
            )}
            <Handle
              type="source"
              id={port}
              position={Position.Right}
              style={{ top }}
              aria-label={label}
            />
          </div>
        );
      })}
    </div>
  );
});
