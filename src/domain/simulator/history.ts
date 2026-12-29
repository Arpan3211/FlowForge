import { z } from "zod";
import { nodeIdSchema, workflowGraphSchema } from "@/domain/workflow/schema";
import type { RunEvent, RunSource, RunStatus } from "./types";

/** Per workflow. Sizes are characters of JSON, close enough to bytes. */
export const MAX_RUNS = 20;
export const MAX_HISTORY_SIZE = 5_000_000;

/** How often a run in progress says it is alive, to a store that needs telling. */
export const HEARTBEAT_EVERY_MS = 10_000;
/**
 * Silence after which such a run counts as interrupted. Longer than a minute,
 * because browsers slow the timers of hidden tabs to about that.
 */
export const HEARTBEAT_STALE_MS = 150_000;

export type StoredStatus = RunStatus | "running" | "interrupted";

export interface RunMeta {
  id: string;
  workflowId: string;
  source: RunSource;
  status: StoredStatus;
  startedAt: number;
  size: number;
  retryOf?: string;
  /** What the run shows, for the example runs. */
  note?: string;
}

export interface RunRecord extends RunMeta {
  events: RunEvent[];
}

export const runMetaSchema = z.object({
  id: z.string().min(1),
  workflowId: z.string().min(1),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("draft") }),
    z.object({ kind: z.literal("version"), version: z.int().min(1) }),
  ]),
  status: z.enum(["running", "interrupted", "succeeded", "failed", "cancelled", "timedOut"]),
  startedAt: z.number(),
  size: z.int().min(0),
  retryOf: z.string().optional(),
  /** What the run shows, for the example runs. */
  note: z.string().max(200).optional(),
});

const nodeEvent = z.looseObject({
  type: z.enum([
    "nodeStarted",
    "attemptStarted",
    "attemptFailed",
    "nodeSucceeded",
    "nodeReused",
    "nodeFailed",
    "nodeSkipped",
    "nodeCancelled",
  ]),
  seq: z.int(),
  at: z.number(),
  nodeId: nodeIdSchema,
});

/** Enough structure that reading a stored run cannot break the viewer. */
export const runEventsSchema = z.tuple(
  [
    z.looseObject({
      type: z.literal("runStarted"),
      seq: z.int(),
      at: z.number(),
      graph: workflowGraphSchema,
    }),
  ],
  z.union([
    nodeEvent,
    z.looseObject({ type: z.literal("runFinished"), seq: z.int(), at: z.number() }),
  ]),
);

/**
 * The oldest runs to delete so that the rest fit both limits. A run still in
 * progress is never chosen.
 */
export function runsToPrune(
  runs: readonly RunMeta[],
  maxRuns = MAX_RUNS,
  maxSize = MAX_HISTORY_SIZE,
): string[] {
  let count = runs.length;
  let size = runs.reduce((total, run) => total + run.size, 0);
  const oldestFirst = [...runs].sort((a, b) => a.startedAt - b.startedAt);
  const doomed: string[] = [];
  for (const run of oldestFirst) {
    if (count <= maxRuns && size <= maxSize) break;
    if (run.status === "running") continue;
    doomed.push(run.id);
    count--;
    size -= run.size;
  }
  return doomed;
}
