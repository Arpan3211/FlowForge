"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { CONNECT_FIELD } from "@/features/config-panel/connections-section";
import { useEditorStore } from "./store-context";

export const SHORTCUT_HELP = [
  ["Ctrl Z", "Undo"],
  ["Ctrl Shift Z", "Redo"],
  ["Ctrl C / X / V", "Copy, cut, paste"],
  ["Ctrl D", "Duplicate"],
  ["Ctrl A", "Select all"],
  ["Ctrl S", "Save now"],
  ["Delete", "Remove selection"],
  ["Shift L", "Auto-layout"],
  ["Tab, then Enter", "Focus and select a node"],
  ["C", "Connect the selected node"],
  ["Arrow keys", "Move selected nodes"],
  ["Shift drag", "Select an area"],
  ["Escape", "Clear selection"],
] as const;

const PANEL = "[data-config-panel]";

/** Typing, menus and dialogs keep their normal keys. */
const isElsewhere = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(
    "input, textarea, select, [contenteditable=true], [role=dialog], [role=alertdialog], [role=menu]",
  ) !== null;

const inField = (target: EventTarget | null) =>
  isElsewhere(target) || (target instanceof Element && target.closest(PANEL) !== null);

interface Actions {
  /** False while the editor is not on screen. */
  enabled: boolean;
  save: () => void;
  autoLayout: () => void;
}

export function useShortcuts({ enabled, save, autoLayout }: Actions) {
  const store = useEditorStore();

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey) return;
      const state = store.getState();
      const key = event.key.toLowerCase();
      const modified = event.ctrlKey || event.metaKey;
      // Saving works everywhere, so the browser's own save dialog never opens.
      if (modified && key === "s") {
        event.preventDefault();
        save();
        return;
      }
      if (isElsewhere(event.target)) return;
      // Delete on a panel button must not delete the node being edited.
      if (!modified && event.target instanceof Element && event.target.closest(PANEL)) return;
      let action: (() => void) | undefined;

      // Chrome keeps an invisible selection in a password box after focus has
      // left it, and then never fires the copy event. Real selections have text.
      if (modified && (key === "c" || key === "x")) {
        const selection = window.getSelection();
        if (!selection?.toString()) selection?.removeAllRanges();
      }

      if (event.ctrlKey || event.metaKey) {
        if (key === "z") action = event.shiftKey ? state.redo : state.undo;
        else if (key === "y") action = state.redo;
        else if (key === "a") action = state.selectAll;
        else if (key === "d") action = state.duplicate;
      } else if (key === "c" && state.selectedNodes.size === 1) {
        const [id] = state.selectedNodes;
        action = () => state.focusField(id!, [CONNECT_FIELD]);
      } else if (key === "delete" || key === "backspace") action = state.removeSelection;
      else if (key === "escape") action = state.clearSelection;
      else if (key === "l" && event.shiftKey) action = autoLayout;

      if (action) {
        event.preventDefault();
        action();
      }
    };

    // Native clipboard events need no permission prompt.
    const onCopy = (event: ClipboardEvent) => {
      if (inField(event.target) || window.getSelection()?.toString()) return;
      const copied = store.getState().copy();
      if (!copied) return;
      event.clipboardData?.setData("text/plain", copied.text);
      event.preventDefault();
      if (copied.removed) {
        toast.info(`Copied without ${copied.removed} sensitive header(s)`, {
          description: "Pasting in this tab keeps them.",
        });
      }
      if (copied.samples) {
        toast.info(`Copied without ${copied.samples} sample output(s)`, {
          description: "Pasting in this tab keeps them.",
        });
      }
      if (event.type === "cut") store.getState().removeSelection();
    };
    const onPaste = (event: ClipboardEvent) => {
      if (inField(event.target)) return;
      const text = event.clipboardData?.getData("text/plain");
      if (text && store.getState().paste(text)) event.preventDefault();
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, [store, enabled, save, autoLayout]);
}
