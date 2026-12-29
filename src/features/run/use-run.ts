"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { createStore, type StoreApi } from "zustand/vanilla";
import { useRepository } from "@/data/repository-provider";
import { runWorkflow, type RunOptions } from "@/domain/simulator/engine";
import { HEARTBEAT_EVERY_MS, MAX_RUNS } from "@/domain/simulator/history";
import type { RawRun, Reuse } from "@/domain/simulator/retry";
import { createRunLog, type RunLog } from "@/domain/simulator/run-log";
import type { Clock, RunSource } from "@/domain/simulator/types";
import type { NodeId } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { holdRunLock } from "./locks";
import { createSaveGate } from "./save-gate";

const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout(callback, ms) {
    const timer = window.setTimeout(callback, ms);
    return () => window.clearTimeout(timer);
  },
};

/** How often a run in progress is written, in case the tab closes. */
const SAVE_EVERY_MS = 1000;

/**
 * How often the screen catches up with a run. Redrawing a large graph on every
 * frame kept compositing busy; ten times a second still reads as live.
 */
const SHOW_EVERY_MS = 100;

/** Unmasked values for retrying. In memory only, so a reload forgets them. */
const rawRuns = new Map<string, RawRun>();
export const rawRunOf = (runId: string) => rawRuns.get(runId);
export const forgetRawRuns = () => rawRuns.clear();

export interface RunProgress {
  /** Events so far, updated at most every `SHOW_EVERY_MS`. */
  length: number;
  done: boolean;
  /** The last write to history failed, so what is stored is out of date. */
  unsaved?: boolean;
}

/** A run being made, or one read back from history. */
export interface RunHandle {
  id: string;
  source: RunSource;
  retryOf?: string | undefined;
  log: RunLog;
  progress: StoreApi<RunProgress>;
  /** Writes the run to history again. Only for a run made in this tab. */
  save?: () => void;
}

export type RunRequest = Pick<RunOptions, "graph" | "source" | "forced" | "timeoutMs" | "reuse"> & {
  retryOf?: string;
};

export const sourceLabel = (source: RunSource) =>
  source.kind === "draft" ? "Draft" : `Version ${source.version}`;

/** Holds the latest run. One at a time; leaving the editor cancels it. */
export function useRun(workflowId: string) {
  const repository = useRepository();
  const [current, setCurrent] = useState<RunHandle | null>(null);
  const [running, setRunning] = useState(false);
  /** Bumped whenever stored history changes. */
  const [saved, setSaved] = useState(0);
  const controller = useRef<AbortController>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback(
    (request: RunRequest): RunHandle => {
      controller.current?.abort();
      const own = new AbortController();
      controller.current = own;

      const { retryOf, ...options } = request;
      const id = crypto.randomUUID();
      const startedAt = Date.now();
      const log = createRunLog();
      const progress = createStore<RunProgress>()(() => ({ length: 0, done: false }));
      const handle: RunHandle = { id, source: request.source, retryOf, log, progress };

      const outputs = new Map<NodeId, Reuse>();
      rawRuns.set(id, { graph: request.graph, outputs });
      for (const old of [...rawRuns.keys()].slice(0, -MAX_RUNS)) rawRuns.delete(old);

      let pending = 0;
      const refresh = (done: boolean) => {
        window.clearTimeout(pending);
        pending = 0;
        progress.setState({ length: log.events.length, done });
      };

      // Writes go one after another, so a late one cannot undo a newer one.
      const lock = holdRunLock(id);
      let written = -1;
      const gate = createSaveGate(repository.partialBytesPerSecond);
      let queue: Promise<unknown> = lock;
      let warned = false;
      let latest: ReturnType<typeof log.end>["status"] = "running";
      const warn = (message: string) => {
        if (!warned) toast.warning(message);
        warned = true;
      };
      const persist = (status: typeof latest) => {
        latest = status;
        const events = [...log.events];
        written = events.length;
        gate.wrote(events);
        queue = queue
          .then(() =>
            repository.saveRun({
              id,
              workflowId,
              source: request.source,
              status,
              startedAt,
              events,
              ...(retryOf && { retryOf }),
            }),
          )
          .then(
            (kept) => {
              if (!kept) warn("This run is too large to keep in history");
              progress.setState({ unsaved: false });
              setSaved((count) => count + 1);
            },
            () => {
              // So that the next tick tries again while the run goes on.
              written = -1;
              progress.setState({ unsaved: true });
              warn("The run could not be saved to history");
            },
          );
        return queue;
      };

      const finished = runWorkflow({
        ...options,
        catalog: nodeRegistry,
        clock: systemClock,
        signal: own.signal,
        remember: (nodeId, result) => outputs.set(nodeId, result),
        emit(event) {
          log.append(event);
          pending ||= window.setTimeout(() => refresh(false), SHOW_EVERY_MS);
        },
      });
      handle.save = () => void persist(latest);
      setCurrent(handle);
      setRunning(true);
      void persist("running");
      const timer = window.setInterval(() => {
        if (log.events.length !== written && gate.ready()) void persist("running");
      }, repository.saveEveryMs ?? SAVE_EVERY_MS);
      // Separate from writing: a long delay produces no events to write.
      const beat = window.setInterval(() => {
        repository.heartbeat?.(workflowId, id).catch(() => {});
      }, HEARTBEAT_EVERY_MS);
      const stopTimers = () => {
        window.clearInterval(timer);
        window.clearInterval(beat);
      };

      void finished
        .then(async (status) => {
          refresh(true);
          if (controller.current === own) setRunning(false);
          stopTimers();
          await persist(status);
        })
        .catch(() => toast.error("The simulator stopped unexpectedly"))
        .finally(async () => {
          stopTimers();
          (await lock)();
        });
      return handle;
    },
    [repository, workflowId],
  );

  const cancel = useCallback(() => controller.current?.abort(), []);
  /** Drops a run that was deleted from history. No id means all of them. */
  const forget = useCallback((id?: string) => {
    if (id) rawRuns.delete(id);
    else rawRuns.clear();
    setCurrent((run) => (id && run?.id !== id ? run : null));
  }, []);
  return { current, running, saved, start, cancel, forget };
}
