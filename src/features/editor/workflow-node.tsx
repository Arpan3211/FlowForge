"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { CircleHelp } from "lucide-react";
import { memo } from "react";
import type { NodeId } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { cn } from "@/lib/utils";
import type { FlowNode } from "./flow-adapter";
import { useEditor } from "./store-context";

const FALLBACK_PORTS = [{ id: "out", label: "Output" }];

/** Draws any node type from its registry entry. */
export const WorkflowNodeView = memo(function WorkflowNodeView({
  id,
  selected,
}: NodeProps<FlowNode>) {
  const node = useEditor((state) => state.graph.nodes[id as NodeId]);
  if (!node) return null;

  const definition = nodeRegistry.get(node.type);
  const Icon = definition?.icon ?? CircleHelp;
  const outputs = definition?.outputs ?? FALLBACK_PORTS;

  return (
    <div
      className={cn(
        "flex min-h-16 w-52 items-center gap-3 rounded-xl border bg-card px-3 py-2 text-card-foreground shadow-sm",
        selected && "border-ring ring-3 ring-ring/50",
        outputs.length > 1 && "pr-12",
      )}
    >
      {(definition?.hasInput ?? true) && <Handle type="target" position={Position.Left} />}
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{node.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {definition?.label ?? "Unknown node type"}
        </p>
      </div>
      {outputs.map((port, index) => {
        const top = `${((index + 1) * 100) / (outputs.length + 1)}%`;
        return (
          <div key={port.id}>
            {outputs.length > 1 && (
              <span
                className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground"
                style={{ top }}
              >
                {port.label}
              </span>
            )}
            <Handle
              type="source"
              id={port.id}
              position={Position.Right}
              style={{ top }}
              aria-label={port.label}
            />
          </div>
        );
      })}
    </div>
  );
});
