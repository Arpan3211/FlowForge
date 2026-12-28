"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRepository } from "@/data/repository-provider";
import { createAutosaver, type Autosaver, type SaveStatus } from "./autosave";
import { useEditorStore } from "./store-context";

export function useAutosave(workflowId: string, revision: number) {
  const repository = useRepository();
  const store = useEditorStore();
  const [status, setStatus] = useState<SaveStatus>("saved");
  const saver = useRef<Autosaver>(null);

  useEffect(() => {
    saver.current ??= createAutosaver({
      revision,
      save: (expected, graph) => repository.saveDraft(workflowId, expected, graph),
      onStatus: setStatus,
    });
    const autosaver = saver.current;
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.graph !== previous.graph) autosaver.schedule(state.graph);
    });
    const flushIfHidden = () => {
      if (document.visibilityState === "hidden") void autosaver.flush();
    };
    document.addEventListener("visibilitychange", flushIfHidden);

    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", flushIfHidden);
      void autosaver.flush();
    };
  }, [repository, store, workflowId, revision]);

  const unsaved = status !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const flush = useCallback(() => void saver.current?.flush(), []);
  const settle = useCallback(async () => (await saver.current?.settle()) ?? null, []);
  const markConflict = useCallback(() => saver.current?.markConflict(), []);
  return { status, flush, settle, markConflict };
}
