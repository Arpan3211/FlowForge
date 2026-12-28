import type { NodeCatalog } from "@/domain/workflow/catalog";
import { MASK } from "@/domain/workflow/headers";
import type { Json, NodeId, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";
import { validateWorkflow } from "@/domain/workflow/validation";
import { createRunLog } from "./run-log";
import type { RunEvent } from "./types";

/** A finished node's result, handed to a retry instead of running it again. */
export interface Reuse {
  output: Json;
  port?: string;
}

/** The unmasked values of a run. Held in memory only, never stored or shown. */
export interface RawRun {
  graph: WorkflowGraph;
  outputs: ReadonlyMap<NodeId, Reuse>;
}

export type RetryPlan =
  | { ok: true; graph: WorkflowGraph; reuse: ReadonlyMap<NodeId, Reuse> }
  | { ok: false; reason: string };

const masked = (value: unknown) => (JSON.stringify(value) ?? "").includes(MASK);

/**
 * A retry runs the same snapshot again, keeping every result that succeeded, so
 * each rerun node gets the input it got before. Without the raw values, a mask
 * in anything needed makes that impossible: the mask is never sent as data.
 */
export function planRetry(
  events: readonly RunEvent[],
  catalog: NodeCatalog,
  raw?: RawRun,
): RetryPlan {
  const [first] = events;
  if (first?.type !== "runStarted") return { ok: false, reason: "This run has no snapshot." };

  const graph = raw?.graph ?? first.graph;
  const reuse = new Map<NodeId, Reuse>();
  for (const [id, node] of createRunLog(events).end().nodes) {
    if (node.status !== "succeeded") continue;
    const kept =
      raw?.outputs.get(id) ??
      (node.output !== undefined
        ? { output: node.output, ...(node.port !== undefined && { port: node.port }) }
        : undefined);
    if (kept) reuse.set(id, kept);
  }

  if (!raw) {
    const rerun = (Object.values(graph.nodes) as WorkflowNode[]).filter((n) => !reuse.has(n.id));
    if (rerun.some((node) => masked(node.config)) || [...reuse.values()].some(masked)) {
      return {
        ok: false,
        reason:
          "Retry is not possible: this run used values that were masked, and the real ones are not kept after a reload. Start a new run instead.",
      };
    }
  }
  if (validateWorkflow(graph, catalog).some((issue) => issue.severity === "error")) {
    return { ok: false, reason: "Retry is not possible: the snapshot is no longer valid." };
  }
  return { ok: true, graph, reuse };
}
