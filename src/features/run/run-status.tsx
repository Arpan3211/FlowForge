import { Square } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { RunState } from "@/domain/simulator/run-log";
import type { RunStatus as Status } from "@/domain/simulator/types";
import type { NodeId, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";
import { sourceLabel, type RunHandle } from "./use-run";

const WORDS: Record<Status | "running" | "interrupted", string> = {
  running: "in progress",
  interrupted: "was interrupted",
  succeeded: "succeeded",
  failed: "failed",
  cancelled: "was cancelled",
  timedOut: "timed out",
};

export const statusWords = (status: RunState["status"]) => WORDS[status];

export function snapshotOf(run: RunHandle): WorkflowGraph | undefined {
  const [first] = run.log.events;
  return first?.type === "runStarted" ? first.graph : undefined;
}

function describe(run: RunHandle, done: boolean): string {
  const label = `${sourceLabel(run.source)} run`;
  if (!done) return `${label} in progress (simulated)…`;

  const { status, nodes } = run.log.end();
  const graph = snapshotOf(run);
  const parts = (["succeeded", "failed", "skipped", "cancelled", "interrupted"] as const).flatMap(
    (outcome) => {
      const ids = [...nodes].filter(([, node]) => node.status === outcome).map(([id]) => id);
      if (ids.length === 0) return [];
      const names = ids.map((id: NodeId) => (graph?.nodes[id] as WorkflowNode).name);
      const which = outcome === "failed" ? ` (${names.slice(0, 5).join(", ")})` : "";
      return [`${ids.length} ${outcome}${which}`];
    },
  );
  return `${label} ${WORDS[status]}: ${parts.join(", ")}. Simulated.`;
}

function Text({ run }: { run: RunHandle }) {
  const done = useStore(run.progress, (state) => state.done);
  return <>{describe(run, done)}</>;
}

interface Props {
  run: RunHandle | null;
  running: boolean;
  onCancel: () => void;
}

export function RunStatusBar({ run, running, onCancel }: Props) {
  return (
    <div className={run ? "flex items-center gap-2 border-t px-3 py-1.5 text-sm" : "sr-only"}>
      {/* Always present, so that screen readers hear the result. */}
      <p role="status" aria-label="Run status" className="min-w-0 flex-1">
        {run && <Text key={run.id} run={run} />}
      </p>
      {running && (
        <Button size="sm" variant="outline" onClick={onCancel}>
          <Square /> Cancel run
        </Button>
      )}
    </div>
  );
}
