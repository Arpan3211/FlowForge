"use client";

import { Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { connectableTargets } from "@/domain/workflow/connections";
import type { NodeId, WorkflowEdge, WorkflowNode } from "@/domain/workflow/types";
import { useEditor, useEditorStore } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { nodeUi } from "@/nodes/ui-registry";
import { controlClass } from "./field-shell";

/** The id of the first "connect to" list, which the C shortcut focuses. */
export const CONNECT_FIELD = "connect";

/** Makes and removes connections without dragging between handles. */
export function ConnectionsSection({ node }: { node: WorkflowNode }) {
  const graph = useEditor((state) => state.graph);
  const store = useEditorStore();
  const section = useRef<HTMLElement>(null);
  const edges = Object.values(graph.edges) as WorkflowEdge[];
  const ui = nodeUi(node.type);
  const ports = nodeRegistry.get(node.type)?.outputs ?? [];
  const nameOf = (id: NodeId) => graph.nodes[id]?.name ?? "a missing node";

  const remove = (edge: WorkflowEdge) => {
    store.getState().run({ type: "removeElements", nodeIds: [], edgeIds: [edge.id] });
    // The button goes with the connection, so focus needs somewhere to be.
    section.current?.focus();
  };

  const link = (edge: WorkflowEdge, text: string) => (
    <li key={edge.id} className="flex items-center justify-between gap-2">
      <span className="truncate">{text}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove connection ${text.toLowerCase()}`}
        onClick={() => remove(edge)}
      >
        <X />
      </Button>
    </li>
  );

  const incoming = edges.filter((edge) => edge.target === node.id);

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Connections"
      className="grid gap-2 text-sm outline-none"
    >
      <h3 className="font-medium">Connections</h3>
      {incoming.length > 0 && (
        <ul>{incoming.map((edge) => link(edge, `From ${nameOf(edge.source)}`))}</ul>
      )}
      {ports.map((port, index) => {
        const label = ports.length > 1 ? (ui.portLabels?.[port] ?? port) : "Output";
        return (
          <div key={port} className="grid gap-1">
            <ul>
              {edges
                .filter((edge) => edge.source === node.id && edge.sourcePort === port)
                .map((edge) =>
                  link(edge, `${ports.length > 1 ? `${label} to` : "To"} ${nameOf(edge.target)}`),
                )}
            </ul>
            <ConnectTo
              id={index === 0 ? `config-${CONNECT_FIELD}` : `connect-${port}`}
              label={`Connect ${label} to`}
              source={node.id}
              port={port}
            />
          </div>
        );
      })}
    </section>
  );
}

interface ConnectToProps {
  id: string;
  label: string;
  source: NodeId;
  port: string;
}

function ConnectTo({ id, label, source, port }: ConnectToProps) {
  const graph = useEditor((state) => state.graph);
  const store = useEditorStore();
  const [chosen, setChosen] = useState("");
  const targets = connectableTargets(graph, nodeRegistry, source, port);
  const target = targets.find((item) => item === chosen);

  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <div className="flex gap-1">
        <select
          id={id}
          className={controlClass}
          value={target ?? ""}
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value="" className="bg-popover">
            {targets.length > 0 ? "Choose a node…" : "No node can be connected"}
          </option>
          {targets.map((item) => (
            <option key={item} value={item} className="bg-popover">
              {graph.nodes[item]!.name} ({graph.nodes[item]!.key})
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={label.replace(/ to$/, "")}
          disabled={!target}
          onClick={() => {
            if (!target) return;
            store.getState().connect({ source, sourcePort: port, target });
            setChosen("");
          }}
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
}
