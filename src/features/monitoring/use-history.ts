"use client";

import { useCallback, useEffect, useState } from "react";
import { createStore } from "zustand/vanilla";
import { useRepository } from "@/data/repository-provider";
import type { RunMeta } from "@/domain/simulator/history";
import { createRunLog } from "@/domain/simulator/run-log";
import { markInterrupted } from "@/features/run/mark-interrupted";
import type { RunHandle, RunProgress } from "@/features/run/use-run";

/** The stored runs of one workflow. `saved` changes when they do. */
export function useHistory(workflowId: string, saved: number, busy: string | undefined) {
  const repository = useRepository();
  const [runs, setRuns] = useState<RunMeta[] | "failed" | null>(null);
  const [deleted, setDeleted] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const found = await markInterrupted(repository, workflowId, { except: busy });
      if (active) setRuns(found);
    };
    load().catch(() => active && setRuns("failed"));
    return () => {
      active = false;
    };
  }, [repository, workflowId, saved, deleted, busy]);

  const remove = useCallback(
    async (id?: string) => {
      await (id ? repository.deleteRun(workflowId, id) : repository.deleteRuns(workflowId));
      setDeleted((count) => count + 1);
    },
    [repository, workflowId],
  );
  return { runs, remove };
}

/** Reads a stored run for viewing. */
export async function openRun(
  repository: ReturnType<typeof useRepository>,
  meta: RunMeta,
): Promise<RunHandle> {
  const record = await repository.getRun(meta.workflowId, meta.id);
  const log = createRunLog(record.events);
  if (meta.status === "interrupted") log.interrupt();
  const progress = createStore<RunProgress>()(() => ({ length: log.events.length, done: true }));
  return { id: meta.id, source: meta.source, retryOf: meta.retryOf, log, progress };
}
