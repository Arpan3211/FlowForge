"use client";

import { useEffect, type RefObject } from "react";
import type { NodeId } from "@/domain/workflow/types";
import { useEditor, useEditorStore } from "@/features/editor/store-context";

/** The ids the form gives its controls, most specific first. */
export function fieldIds(path: readonly (string | number)[] = []): string[] {
  const [key, row, part] = path;
  if (key === undefined) return ["node-name"];
  if (row !== undefined) return [`${key}-${row}-${part ?? "name"}`];
  return [`config-${key}`];
}

/** Focuses the setting an issue points at, once its form is on screen. */
export function useFocusRequest(form: RefObject<HTMLFormElement | null>, nodeId: NodeId) {
  const store = useEditorStore();
  const request = useEditor((state) =>
    state.focusRequest?.nodeId === nodeId ? state.focusRequest : null,
  );

  useEffect(() => {
    if (!request) return;
    const find = (id: string) => form.current?.querySelector<HTMLElement>(`[id="${id}"]`);
    // A setting with no control of its own falls back to the node name.
    const target = [...fieldIds(request.path), "node-name"].map(find).find(Boolean);
    target?.closest("details")?.setAttribute("open", "");
    target?.focus();
    target?.scrollIntoView?.({ block: "nearest" });
    store.getState().clearFocusRequest();
  }, [request, form, store]);
}
