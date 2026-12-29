import type { NodeCatalog } from "@/domain/workflow/catalog";
import type { Json, WorkflowGraph } from "@/domain/workflow/types";
import { withoutSamples } from "@/domain/workflow/versions";
import { createRedactor } from "./redact";
import { taintedOutputs, valueAt } from "./taint";
import type { RunEvent } from "./types";

/**
 * Masks a finished log again, for a store that cannot trust who wrote it: by
 * sensitive names at any depth, and by what flows into sensitive headers. Every
 * secret is collected before anything is masked, so earlier copies go too.
 * Best-effort, like the engine: an unnamed secret cannot be recognised.
 */
export function maskEvents(events: readonly RunEvent[], catalog: NodeCatalog): RunEvent[] {
  const [first, ...rest] = events;
  if (first?.type !== "runStarted") return createRedactor().redact(events as unknown as Json) as never;

  const redactor = createRedactor();
  const graph: WorkflowGraph = withoutSamples(first.graph);
  const tainted = taintedOutputs(graph, catalog);
  for (const event of rest) {
    if (event.type !== "nodeSucceeded" && event.type !== "nodeReused") continue;
    for (const path of tainted.get(event.nodeId) ?? []) {
      redactor.add(valueAt(event.output, path) ?? null);
    }
  }
  return redactor.redact([{ ...first, graph }, ...rest] as unknown as Json) as never;
}
