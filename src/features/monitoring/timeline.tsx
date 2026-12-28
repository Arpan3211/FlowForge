import { ChevronLeft, ChevronRight, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RunEvent } from "@/domain/simulator/types";
import type { NodeId, WorkflowGraph } from "@/domain/workflow/types";

const VERBS: Record<RunEvent["type"], string> = {
  runStarted: "Run started",
  nodeStarted: "started",
  attemptStarted: "attempt started",
  attemptFailed: "attempt failed",
  nodeSucceeded: "succeeded",
  nodeReused: "kept its earlier output",
  nodeFailed: "failed",
  nodeSkipped: "was skipped",
  nodeCancelled: "was cancelled",
  runFinished: "Run finished",
};

export function describeEvent(events: readonly RunEvent[], position: number): string {
  const event = events[position - 1];
  if (!event) return "Before the run";
  const [first] = events;
  const graph: WorkflowGraph | undefined =
    first?.type === "runStarted" ? first.graph : undefined;
  const name = "nodeId" in event ? `${graph?.nodes[event.nodeId as NodeId]?.name} ` : "";
  return `${name}${VERBS[event.type]} at ${((event.at - first!.at) / 1000).toFixed(2)} s`;
}

interface Props {
  events: readonly RunEvent[];
  length: number;
  /** Null follows the newest event. */
  position: number | null;
  onChange: (position: number | null) => void;
}

/** A native slider, so arrows, Page Up and Down, Home and End all work. */
export function Timeline({ events, length, position, onChange }: Props) {
  const at = position ?? length;
  const go = (next: number) => onChange(next >= length ? null : Math.max(0, next));
  const text = `Event ${at} of ${length}: ${describeEvent(events, at)}`;

  return (
    <section aria-label="Replay" className="flex flex-wrap items-center gap-2 border-t px-3 py-2">
      <Button size="icon" variant="ghost" aria-label="Previous event" disabled={at === 0} onClick={() => go(at - 1)}>
        <ChevronLeft />
      </Button>
      <input
        type="range"
        min={0}
        max={length}
        step={1}
        value={at}
        aria-label="Replay position"
        aria-valuetext={text}
        className="min-w-40 flex-1"
        onChange={(event) => go(Number(event.target.value))}
      />
      <Button size="icon" variant="ghost" aria-label="Next event" disabled={at >= length} onClick={() => go(at + 1)}>
        <ChevronRight />
      </Button>
      <Button size="sm" variant="ghost" disabled={position === null} onClick={() => onChange(null)}>
        <ChevronsRight /> Latest
      </Button>
      <p className="w-full text-xs text-muted-foreground">{text}</p>
    </section>
  );
}
