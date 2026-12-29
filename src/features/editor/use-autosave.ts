"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DraftSession } from "@/data/repository";
import { useRepository } from "@/data/repository-provider";
import { RESUME_EVENT } from "@/lib/resume";
import { createAutosaver, type Autosaver, type SaveStatus } from "./autosave";
import { useEditorStore } from "./store-context";

/** How often to try again while the server cannot be reached. */
const RETRY_MS = 5000;

export function useAutosave(workflowId: string, name: string, revision: number) {
  const repository = useRepository();
  const store = useEditorStore();
  const [status, setStatus] = useState<SaveStatus>("saved");
  const saver = useRef<Autosaver>(null);
  /** For an account: the copy of unconfirmed edits kept in this browser. */
  const draft = useRef<DraftSession>(null);

  useEffect(() => {
    const session = repository.account?.openDraft(workflowId, name) ?? null;
    draft.current = session;
    saver.current ??= createAutosaver({
      revision,
      save: (expected, graph) => repository.saveDraft(workflowId, expected, graph),
      onStatus: setStatus,
      onSaved: (graph, confirmed, newer) => {
        // A newer edit now builds on the revision just written.
        if (newer) void draft.current?.keep(newer, confirmed);
        else void draft.current?.saved(graph);
      },
    });
    const autosaver = saver.current;
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.graph === previous.graph) return;
      void session?.keep(state.graph, autosaver.revision());
      autosaver.schedule(state.graph);
    });
    const flushIfHidden = () => {
      if (document.visibilityState === "hidden") void autosaver.flush();
    };
    document.addEventListener("visibilitychange", flushIfHidden);

    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", flushIfHidden);
      // The copy stays claimed until the last write has had its chance.
      void autosaver.flush().finally(() => session?.close());
    };
  }, [repository, store, workflowId, name, revision]);

  const flush = useCallback(() => void saver.current?.flush(), []);

  const waiting = status === "offline" || status === "signedOut";
  useEffect(() => {
    if (!waiting) return;
    window.addEventListener("online", flush);
    window.addEventListener(RESUME_EVENT, flush);
    // The server can be back without the browser ever having been offline.
    const timer = status === "offline" ? window.setInterval(flush, RETRY_MS) : undefined;
    return () => {
      window.removeEventListener("online", flush);
      window.removeEventListener(RESUME_EVENT, flush);
      window.clearInterval(timer);
    };
  }, [waiting, status, flush]);

  const unsaved = status !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const settle = useCallback(async () => (await saver.current?.settle()) ?? null, []);
  const markConflict = useCallback(() => saver.current?.markConflict(), []);
  const discard = useCallback(async () => draft.current?.discard(), []);
  return { status, flush, settle, markConflict, discard };
}
