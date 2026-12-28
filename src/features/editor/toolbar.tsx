"use client";

import { LayoutGrid, Redo2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { useEditor } from "./store-context";

export function Toolbar({ onAutoLayout }: { onAutoLayout: () => void }) {
  // Booleans, so the toolbar ignores edits that do not change its buttons.
  const canUndo = useEditor((state) => state.past.length > 0);
  const canRedo = useEditor((state) => state.future.length > 0);
  const hasSelection = useEditor(
    (state) => state.selectedNodes.size + state.selectedEdges.size > 0,
  );
  const undo = useEditor((state) => state.undo);
  const redo = useEditor((state) => state.redo);
  const removeSelection = useEditor((state) => state.removeSelection);

  const actions = [
    { label: "Undo", icon: Undo2, run: undo, disabled: !canUndo },
    { label: "Redo", icon: Redo2, run: redo, disabled: !canRedo },
    { label: "Delete selection", icon: Trash2, run: removeSelection, disabled: !hasSelection },
    { label: "Auto-layout", icon: LayoutGrid, run: onAutoLayout, disabled: false },
  ];

  return (
    <div role="group" aria-label="Editor actions" className="flex items-center gap-1">
      {actions.map((action) => (
        <Button
          key={action.label}
          variant="ghost"
          size="icon"
          aria-label={action.label}
          title={action.label}
          disabled={action.disabled}
          onClick={action.run}
        >
          <action.icon />
        </Button>
      ))}
      <ShortcutsDialog />
    </div>
  );
}
