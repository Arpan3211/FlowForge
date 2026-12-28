import { applyCommand, type Command } from "./commands";
import type { WorkflowGraph } from "./types";

export const HISTORY_LIMIT = 100;

interface Entry {
  redo: Command;
  undo: Command;
  /** Consecutive commands with the same key become one undo step. */
  mergeKey?: string | undefined;
}

export interface History {
  graph: WorkflowGraph;
  past: readonly Entry[];
  future: readonly Entry[];
}

export const createHistory = (graph: WorkflowGraph): History => ({
  graph,
  past: [],
  future: [],
});

export function execute(history: History, command: Command, mergeKey?: string): History {
  const { graph, inverse } = applyCommand(history.graph, command);
  if (graph === history.graph) return history;

  const last = history.past.at(-1);
  // Merging keeps the oldest inverse, so one undo returns to where it started.
  const past =
    mergeKey && last?.mergeKey === mergeKey
      ? [...history.past.slice(0, -1), { redo: command, undo: last.undo, mergeKey }]
      : [...history.past, { redo: command, undo: inverse, mergeKey }].slice(-HISTORY_LIMIT);

  return { graph, past, future: [] };
}

/** Ends the current merge group, for example when the selection changes. */
export function seal(history: History): History {
  const last = history.past.at(-1);
  if (!last?.mergeKey) return history;
  return { ...history, past: [...history.past.slice(0, -1), { ...last, mergeKey: undefined }] };
}

export function undo(history: History): History {
  const entry = history.past.at(-1);
  if (!entry) return history;
  return {
    graph: applyCommand(history.graph, entry.undo).graph,
    past: history.past.slice(0, -1),
    future: [...history.future, { ...entry, mergeKey: undefined }],
  };
}

export function redo(history: History): History {
  const entry = history.future.at(-1);
  if (!entry) return history;
  return {
    graph: applyCommand(history.graph, entry.redo).graph,
    past: [...history.past, entry],
    future: history.future.slice(0, -1),
  };
}
