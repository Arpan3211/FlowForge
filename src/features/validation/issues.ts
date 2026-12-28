import type { NodeId, WorkflowGraph } from "@/domain/workflow/types";
import { validateWorkflow, type Issue } from "@/domain/workflow/validation";
import { nodeRegistry } from "@/nodes/registry";

interface Result {
  all: Issue[];
  /** "errors:warnings" per node, as a string so selectors can compare it. */
  counts: Map<NodeId, string>;
}

// Every card and the list ask about the same graph; validate it once.
const cache = new WeakMap<WorkflowGraph, Result>();

export function issuesOf(graph: WorkflowGraph): Result {
  let result = cache.get(graph);
  if (result) return result;

  const all = validateWorkflow(graph, nodeRegistry);
  const tally = new Map<NodeId, [number, number]>();
  for (const { nodeId, severity } of all) {
    if (!nodeId) continue;
    const count = tally.get(nodeId) ?? [0, 0];
    count[severity === "error" ? 0 : 1]++;
    tally.set(nodeId, count);
  }
  result = { all, counts: new Map([...tally].map(([id, [e, w]]) => [id, `${e}:${w}`])) };
  cache.set(graph, result);
  return result;
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
