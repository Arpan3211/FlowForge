import {
  RevisionConflictError,
  ServerUnavailableError,
  SignedOutError,
} from "@/data/repository";
import type { Draft, WorkflowGraph } from "@/domain/workflow/types";

export type SaveStatus =
  | "saved"
  | "pending"
  | "saving"
  | "error"
  | "offline"
  | "signedOut"
  | "conflict";

interface Options {
  revision: number;
  save: (expectedRevision: number, graph: WorkflowGraph) => Promise<Draft>;
  onStatus: (status: SaveStatus) => void;
  /** After each successful write, with the revision it produced. */
  onSaved?: (graph: WorkflowGraph, revision: number, newer: WorkflowGraph | null) => void;
  delayMs?: number;
  /** Saves at least this often, however continuous the editing is. */
  maxWaitMs?: number;
}

/**
 * Debounced saving with one write in flight at a time, so revisions never race.
 * A conflict is final: saving again would overwrite someone else's work.
 */
export function createAutosaver({
  revision,
  save,
  onStatus,
  onSaved,
  delayMs = 600,
  maxWaitMs = 3000,
}: Options) {
  /** When the oldest edit not yet being written was made. */
  let waitingSince: number | null = null;
  let unsaved: WorkflowGraph | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> | null = null;
  let conflicted = false;

  async function write(): Promise<void> {
    while (unsaved && !conflicted) {
      const graph = unsaved;
      unsaved = null;
      waitingSince = null;
      onStatus("saving");
      try {
        revision = (await save(revision, graph)).revision;
        onSaved?.(graph, revision, unsaved);
        onStatus(unsaved ? "pending" : "saved");
      } catch (error) {
        // Keep the newest graph so a later attempt can still save it.
        unsaved ??= graph;
        conflicted = error instanceof RevisionConflictError;
        onStatus(
          conflicted
            ? "conflict"
            : error instanceof ServerUnavailableError
              ? "offline"
              : error instanceof SignedOutError
                ? "signedOut"
                : "error",
        );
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
    /** The revision the next write builds on. */
    revision: () => revision,
    /** Writes what is pending. Null when the screen could not all be saved. */
    async settle(): Promise<number | null> {
      await flush();
      if (unsaved && !conflicted) await flush();
      return unsaved || conflicted ? null : revision;
    },
    /** For a conflict found by some other write, such as publishing. */
    markConflict() {
      conflicted = true;
      clearTimeout(timer);
      onStatus("conflict");
    },
    schedule(graph: WorkflowGraph) {
      unsaved = graph;
      if (conflicted) return;
      onStatus("pending");
      clearTimeout(timer);
      waitingSince ??= Date.now();
      const deadline = waitingSince + maxWaitMs - Date.now();
      timer = setTimeout(() => void flush(), Math.max(0, Math.min(delayMs, deadline)));
    },
  };
}

export type Autosaver = ReturnType<typeof createAutosaver>;
