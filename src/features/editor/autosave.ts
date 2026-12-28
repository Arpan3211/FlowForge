import { RevisionConflictError } from "@/data/repository";
import type { Draft, WorkflowGraph } from "@/domain/workflow/types";

export type SaveStatus = "saved" | "pending" | "saving" | "error" | "conflict";

interface Options {
  revision: number;
  save: (expectedRevision: number, graph: WorkflowGraph) => Promise<Draft>;
  onStatus: (status: SaveStatus) => void;
  delayMs?: number;
}

/**
 * Debounced saving with one write in flight at a time, so revisions never race.
 * A conflict is final: saving again would overwrite someone else's work.
 */
export function createAutosaver({ revision, save, onStatus, delayMs = 600 }: Options) {
  let unsaved: WorkflowGraph | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> | null = null;
  let conflicted = false;

  async function write(): Promise<void> {
    while (unsaved && !conflicted) {
      const graph = unsaved;
      unsaved = null;
      onStatus("saving");
      try {
        revision = (await save(revision, graph)).revision;
        onStatus(unsaved ? "pending" : "saved");
      } catch (error) {
        // Keep the newest graph so a later attempt can still save it.
        unsaved ??= graph;
        conflicted = error instanceof RevisionConflictError;
        onStatus(conflicted ? "conflict" : "error");
        return;
      }
    }
  }

  /** Saves now; also the retry after an error. */
  function flush(): Promise<void> {
    clearTimeout(timer);
    writing ??= write().finally(() => {
      writing = null;
    });
    return writing;
  }

  return {
    flush,
    schedule(graph: WorkflowGraph) {
      unsaved = graph;
      if (conflicted) return;
      onStatus("pending");
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
  };
}

export type Autosaver = ReturnType<typeof createAutosaver>;
