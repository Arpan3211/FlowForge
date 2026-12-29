"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ListMessage } from "@/components/list-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useRepository } from "@/data/repository-provider";
import type { RunMeta } from "@/domain/simulator/history";
import { snapshotOf } from "@/features/run/run-status";
import type { RunHandle, RunRequest } from "@/features/run/use-run";
import { HistoryList } from "./history-list";
import { RetryBar } from "./retry-bar";
import { RunViewer } from "./run-viewer";
import { UnsavedBar } from "./unsaved-bar";
import { openRun, useHistory } from "./use-history";

interface Props {
  workflowId: string;
  current: RunHandle | null;
  running: boolean;
  saved: number;
  /** A run read from history, or null to follow the current one. */
  opened: RunHandle | null;
  onOpen: (run: RunHandle | null) => void;
  onRetry: (request: RunRequest) => void;
  onForget: (id?: string) => void;
}

export function Monitor(props: Props) {
  const { workflowId, current, running, saved, opened, onOpen, onRetry, onForget } = props;
  const repository = useRepository();
  const busy = running ? current?.id : undefined;
  const history = useHistory(workflowId, saved, busy);
  /** A run, or "all", waiting for the user to confirm its deletion. */
  const [doomed, setDoomed] = useState<RunMeta | "all" | null>(null);

  const shown = opened ?? current;
  const graph = shown && snapshotOf(shown);
  const runs = Array.isArray(history.runs) ? history.runs : [];

  const select = (id: string) => {
    if (id === current?.id) return onOpen(null);
    const meta = runs.find((run) => run.id === id);
    if (meta) {
      openRun(repository, meta).then(onOpen, () => toast.error("This run cannot be read"));
    }
  };

  const remove = async () => {
    const target = doomed;
    setDoomed(null);
    if (!target) return;
    try {
      const id = target === "all" ? undefined : target.id;
      await history.remove(id);
      onForget(id);
      if (!id || id === opened?.id) onOpen(null);
    } catch {
      toast.error("Could not delete");
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <HistoryList
        runs={runs}
        selected={shown?.id}
        busy={busy}
        onSelect={select}
        onDelete={setDoomed}
        onDeleteAll={() => setDoomed("all")}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {history.runs === "failed" && (
          <p role="alert" className="p-3 text-sm text-destructive">
            Could not read the run history. Reload the page to try again.
          </p>
        )}
        {current && <UnsavedBar run={current} />}
        {shown && graph ? (
          <>
            <RetryBar run={shown} disabled={running} onRetry={onRetry} />
            <div className="flex min-h-0 flex-1">
              <RunViewer key={shown.id} run={shown} graph={graph} />
            </div>
          </>
        ) : (
          <div role="status" className="m-4">
            {history.runs === null ? (
              <p className="text-sm text-muted-foreground">Loading runs…</p>
            ) : (
              <ListMessage
                title="No run selected"
                description="Start a run, or choose one from the history."
              />
            )}
          </div>
        )}
      </div>
      {doomed && (
        <AlertDialog open onOpenChange={(open) => !open && setDoomed(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {doomed === "all" ? "Delete all runs?" : "Delete this run?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                It is removed from {repository.account ? "your account" : "this browser"}. This cannot be
                undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => void remove()}>
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
