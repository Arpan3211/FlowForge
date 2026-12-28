import { RotateCcw } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { planRetry } from "@/domain/simulator/retry";
import { rawRunOf, type RunHandle, type RunRequest } from "@/features/run/use-run";
import { nodeRegistry } from "@/nodes/registry";

interface Props {
  run: RunHandle;
  disabled: boolean;
  onRetry: (request: RunRequest) => void;
}

/** Offered once a run has ended without succeeding. */
export function RetryBar({ run, disabled, onRetry }: Props) {
  const done = useStore(run.progress, (state) => state.done);
  // "running" here means another tab is still making this run.
  if (!done || ["succeeded", "running"].includes(run.log.end().status)) return null;
  const plan = planRetry(run.log.events, nodeRegistry, rawRunOf(run.id));

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-sm">
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || !plan.ok}
        aria-describedby="retry-note"
        onClick={() => {
          if (!plan.ok) return;
          onRetry({ graph: plan.graph, reuse: plan.reuse, source: run.source, retryOf: run.id });
        }}
      >
        <RotateCcw /> Retry
      </Button>
      <p id="retry-note" className={plan.ok ? "text-muted-foreground" : "text-destructive"}>
        {plan.ok
          ? "Same snapshot. Nodes that succeeded keep their output; the rest run again with the same input."
          : plan.reason}
      </p>
    </div>
  );
}
