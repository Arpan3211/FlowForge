import type { NodeId } from "@/domain/workflow/types";
import type { NodeOutcome, RunEvent, RunStatus } from "./types";

export interface RunSummary {
  status: RunStatus | "running";
  outcomes: Map<NodeId, NodeOutcome>;
}

const OUTCOMES = {
  nodeSucceeded: "succeeded",
  nodeFailed: "failed",
  nodeSkipped: "skipped",
  nodeCancelled: "cancelled",
} as const;

export function summarize(events: readonly RunEvent[]): RunSummary {
  const summary: RunSummary = { status: "running", outcomes: new Map() };
  for (const event of events) {
    if (event.type === "runFinished") summary.status = event.status;
    else if (event.type in OUTCOMES && "nodeId" in event) {
      summary.outcomes.set(event.nodeId, OUTCOMES[event.type as keyof typeof OUTCOMES]);
    }
  }
  return summary;
}
