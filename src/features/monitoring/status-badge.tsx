import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  LoaderCircle,
  SkipForward,
  Unplug,
} from "lucide-react";
import { useContext } from "react";
import { useStore } from "zustand";
import type { NodeRunStatus } from "@/domain/simulator/run-log";
import type { NodeId } from "@/domain/workflow/types";
import { cn } from "@/lib/utils";
import { RunViewContext } from "./run-view-context";

/** Each status has its own shape and word, not only a colour. */
const STATUS = {
  pending: { icon: CircleDashed, label: "Not started", tone: "text-muted-foreground" },
  running: { icon: LoaderCircle, label: "Running", tone: "text-sky-700 dark:text-sky-400" },
  waiting: { icon: Clock, label: "Waiting to retry", tone: "text-amber-700 dark:text-amber-400" },
  succeeded: { icon: CircleCheck, label: "Succeeded", tone: "text-emerald-700 dark:text-emerald-400" },
  failed: { icon: CircleX, label: "Failed", tone: "text-destructive" },
  skipped: { icon: SkipForward, label: "Skipped", tone: "text-muted-foreground" },
  cancelled: { icon: Ban, label: "Cancelled", tone: "text-muted-foreground" },
  interrupted: { icon: Unplug, label: "Interrupted", tone: "text-amber-700 dark:text-amber-400" },
} satisfies Record<NodeRunStatus, unknown>;

export function StatusLabel({ status }: { status: NodeRunStatus }) {
  const { icon: Icon, label, tone } = STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1", tone)}>
      <Icon
        aria-hidden
        className={cn("size-3.5", status === "running" && "motion-safe:animate-spin")}
      />
      {label}
    </span>
  );
}

function Badge({ id }: { id: NodeId }) {
  const store = useContext(RunViewContext)!;
  const status = useStore(store, (state) => state.nodes.get(id)?.status ?? "pending");
  return (
    <span className="absolute -top-2.5 right-1 rounded-full border bg-card px-1.5 text-xs">
      <StatusLabel status={status} />
    </span>
  );
}

/** Nothing outside a run view. */
export function RunBadge({ id }: { id: NodeId }) {
  return useContext(RunViewContext) ? <Badge id={id} /> : null;
}
