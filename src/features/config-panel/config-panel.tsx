"use client";

import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { NodeForm } from "./node-form";

const STORAGE_KEY = "flowforge.panel-collapsed";

// Storage can be blocked; the preference is then simply not remembered.
function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function ConfigPanel() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(STORAGE_KEY, String(!collapsed));
    } catch {}
  };
  // An id, so the panel ignores changes to every other node.
  const id = useEditor((state) =>
    state.selectedNodes.size === 1 ? [...state.selectedNodes][0] : undefined,
  );
  const node = useEditor((state) => (id ? state.graph.nodes[id] : undefined));
  // Picking an issue opens a collapsed panel.
  const focusing = useEditor((state) => state.focusRequest !== null);
  if (focusing && collapsed) setCollapsed(false);
  const definition = node && nodeRegistry.get(node.type);

  const Icon = collapsed ? PanelRightOpen : PanelRightClose;
  const label = collapsed ? "Show node settings" : "Hide node settings";

  return (
    <aside
      data-config-panel
      aria-label="Node settings"
      className={collapsed ? "shrink-0 border-l p-1" : "w-80 shrink-0 overflow-y-auto border-l p-3"}
    >
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          title={label}
          aria-expanded={!collapsed}
          onClick={toggle}
        >
          <Icon />
        </Button>
      </div>
      {collapsed ? null : node && definition ? (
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
