import { Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RunStatus as Status } from "@/domain/simulator/types";
import { nodeNames, sourceLabel, type Run } from "./use-run";

const WORDS: Record<Status, string> = {
  succeeded: "succeeded",
  failed: "failed",
  cancelled: "was cancelled",
  timedOut: "timed out",
};

function describe(run: Run): string {
  const label = `${sourceLabel(run.source)} run`;
  const { status } = run.summary;
  if (status === "running") return `${label} in progress (simulated)…`;

  const parts = (["succeeded", "failed", "skipped", "cancelled"] as const).flatMap((outcome) => {
    const names = nodeNames(run, outcome);
    if (names.length === 0) return [];
    const which = outcome === "failed" ? ` (${names.join(", ")})` : "";
    return [`${names.length} ${outcome}${which}`];
  });
  return `${label} ${WORDS[status]}: ${parts.join(", ")}. Simulated.`;
}

export function RunStatus({ run, onCancel }: { run: Run | null; onCancel: () => void }) {
  return (
    <div className={run ? "flex items-center gap-2 border-t px-3 py-1.5 text-sm" : "sr-only"}>
      {/* Always present, so that screen readers hear the result. */}
      <p role="status" aria-label="Run status" className="min-w-0 flex-1">
        {run && describe(run)}
      </p>
      {run?.summary.status === "running" && (
        <Button size="sm" variant="outline" onClick={onCancel}>
          <Square /> Cancel run
        </Button>
      )}
    </div>
  );
}
