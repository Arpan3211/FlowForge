"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { runWorkflow, type RunOptions } from "@/domain/simulator/engine";
import { summarize, type RunSummary } from "@/domain/simulator/summary";
import type { Clock, RunEvent, RunSource } from "@/domain/simulator/types";
import type { WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";

const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout(callback, ms) {
    const timer = window.setTimeout(callback, ms);
    return () => window.clearTimeout(timer);
  },
};

export interface Run {
  source: RunSource;
  /** The graph that ran, as the run itself recorded it. */
  graph: WorkflowGraph;
  events: RunEvent[];
  summary: RunSummary;
}

export type RunRequest = Pick<RunOptions, "graph" | "source" | "forced" | "timeoutMs">;

export const sourceLabel = (source: RunSource) =>
  source.kind === "draft" ? "Draft" : `Version ${source.version}`;

export const nodeNames = (run: Run, outcome: string) =>
  [...run.summary.outcomes]
    .filter(([, found]) => found === outcome)
    .map(([id]) => (run.graph.nodes[id] as WorkflowNode).name);

/** Holds the latest run. One at a time; leaving the editor cancels it. */
export function useRun() {
  const [run, setRun] = useState<Run | null>(null);
  const controller = useRef<AbortController>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback((request: RunRequest) => {
    controller.current?.abort();
    const own = new AbortController();
    controller.current = own;
    const events: RunEvent[] = [];
    let graph = request.graph;

    // Only the start and end are rendered; monitoring will follow each event.
    const publish = () => {
      if (controller.current !== own) return;
      setRun({ source: request.source, graph, events, summary: summarize(events) });
    };
    void runWorkflow({
      ...request,
      catalog: nodeRegistry,
      clock: systemClock,
      signal: own.signal,
      emit(event) {
        events.push(event);
        if (event.type === "runStarted") graph = event.graph;
      },
    }).then(publish, () => toast.error("The simulator stopped unexpectedly"));
    publish();
  }, []);

  const cancel = useCallback(() => controller.current?.abort(), []);
  return { run, start, cancel };
}
