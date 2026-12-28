import type { Json, NodeId } from "@/domain/workflow/types";
import type {
  CancelReason,
  RunError,
  RunEvent,
  RunStatus,
  SkipReason,
} from "./types";

export const CHECKPOINT_EVERY = 100;

export type NodeRunStatus =
  | "pending"
  | "running"
  /** Between a failed attempt and the next one. */
  | "waiting"
  | "succeeded"
  | "failed"
  | "skipped"
  | "cancelled"
  /** The tab closed before the node finished. */
  | "interrupted";

export interface Attempt {
  number: number;
  startedAt: number;
  endedAt?: number;
  status: "running" | "succeeded" | "failed" | "cancelled";
  error?: RunError;
  retryInMs?: number;
}

export interface NodeRunState {
  status: NodeRunStatus;
  attempts: readonly Attempt[];
  input?: Record<string, Json>;
  output?: Json;
  port?: string;
  request?: Json;
  error?: RunError;
  reason?: SkipReason | CancelReason;
  /** Its output was taken from the run being retried. */
  reused?: boolean;
}

export interface RunState {
  status: RunStatus | "running" | "interrupted";
  /** A node untouched between two positions is the same object in both. */
  nodes: ReadonlyMap<NodeId, NodeRunState>;
}

const PENDING: NodeRunState = { status: "pending", attempts: [] };

const lastAttempt = (node: NodeRunState, patch: Partial<Attempt>): readonly Attempt[] => {
  const last = node.attempts.at(-1);
  return last ? [...node.attempts.slice(0, -1), { ...last, ...patch }] : node.attempts;
};

/** The state of one node after one of its events. */
export function reduceNode(node: NodeRunState, event: RunEvent): NodeRunState {
  switch (event.type) {
    case "nodeStarted":
      return { ...node, status: "running", input: event.input };
    case "attemptStarted": {
      const next: Attempt = { number: event.attempt, startedAt: event.at, status: "running" };
      return { ...node, status: "running", attempts: [...node.attempts, next] };
    }
    case "attemptFailed":
      return {
        ...node,
        status: event.retryInMs === undefined ? node.status : "waiting",
        error: event.error,
        attempts: lastAttempt(node, {
          status: "failed",
          endedAt: event.at,
          error: event.error,
          ...(event.retryInMs !== undefined && { retryInMs: event.retryInMs }),
        }),
      };
    case "nodeSucceeded": {
      // An earlier attempt's error no longer describes the node.
      const rest = { ...node };
      delete rest.error;
      return {
        ...rest,
        status: "succeeded",
        output: event.output,
        ...(event.port !== undefined && { port: event.port }),
        ...(event.request !== undefined && { request: event.request }),
        attempts: lastAttempt(node, { status: "succeeded", endedAt: event.at }),
      };
    }
    case "nodeReused":
      return {
        status: "succeeded",
        attempts: [],
        reused: true,
        output: event.output,
        ...(event.port !== undefined && { port: event.port }),
      };
    case "nodeFailed":
      return { ...node, status: "failed", error: event.error };
    case "nodeSkipped":
      return { ...node, status: "skipped", reason: event.reason };
    case "nodeCancelled":
      return {
        ...node,
        status: "cancelled",
        reason: event.reason,
        attempts:
          node.attempts.at(-1)?.status === "running"
            ? lastAttempt(node, { status: "cancelled", endedAt: event.at })
            : node.attempts,
      };
    default:
      return node;
  }
}

interface Checkpoint {
  nodes: ReadonlyMap<NodeId, NodeRunState>;
  status: RunState["status"];
}

/**
 * The event log plus what is needed to show any position in it quickly.
 * `position` is the number of events applied.
 *
 * Each event is reduced exactly once, when it is added. Moving to a position
 * only places those results, starting from the nearest checkpoint, or from the
 * last position when that is closer. So a node's state is the same object
 * however the position was reached.
 */
export function createRunLog(initial: readonly RunEvent[] = []) {
  const events: RunEvent[] = [];
  /** The node state each event produced. */
  const produced: (NodeRunState | undefined)[] = [];
  const checkpoints: Checkpoint[] = [{ nodes: new Map(), status: "running" }];
  const latest = new Map<NodeId, NodeRunState>();
  let status: RunState["status"] = "running";
  let interrupted = false;
  let cursor: { position: number; state: RunState } | null = null;
  let ending: { position: number; state: RunState } | null = null;
  /** For tests: how many events the last move had to apply. */
  let applied = 0;

  function append(event: RunEvent) {
    if (event.type === "runStarted") {
      for (const id of Object.keys(event.graph.nodes) as NodeId[]) latest.set(id, PENDING);
      // Position 0 shows every node as pending.
      checkpoints[0] = { nodes: new Map(latest), status: "running" };
    } else if (event.type === "runFinished") status = event.status;
    else {
      const next = reduceNode(latest.get(event.nodeId) ?? PENDING, event);
      latest.set(event.nodeId, next);
      produced[events.length] = next;
    }
    events.push(event);
    if (events.length % CHECKPOINT_EVERY === 0) {
      checkpoints.push({ nodes: new Map(latest), status });
    }
  }

  function move(position: number): RunState {
    const index = Math.floor(position / CHECKPOINT_EVERY);
    let from = index * CHECKPOINT_EVERY;
    let base: Checkpoint = checkpoints[index]!;
    if (cursor && cursor.position <= position && cursor.position >= from) {
      from = cursor.position;
      base = cursor.state;
    }
    applied = position - from;
    if (applied === 0 && cursor?.state === base) return cursor.state;

    const nodes = new Map(base.nodes);
    let next = base.status;
    for (let i = from; i < position; i++) {
      const event = events[i]!;
      if (event.type === "runFinished") next = event.status;
      else if (event.type !== "runStarted") nodes.set(event.nodeId, produced[i]!);
    }
    cursor = { position, state: { nodes, status: next } };
    return cursor.state;
  }

  /** What never finished is shown as interrupted, not as still running. */
  function markEnd(state: RunState): RunState {
    if (ending?.position === events.length) return ending.state;
    const nodes = new Map(state.nodes);
    for (const [id, node] of nodes) {
      if (node.status === "running" || node.status === "waiting") {
        nodes.set(id, { ...node, status: "interrupted" });
      }
    }
    ending = { position: events.length, state: { nodes, status: "interrupted" } };
    return ending.state;
  }

  const log = {
    events: events as readonly RunEvent[],
    append,
    /** For a run that can no longer finish. */
    interrupt() {
      interrupted = true;
    },
    stateAt(position: number): RunState {
      const clamped = Math.max(0, Math.min(events.length, Math.round(position)));
      const state = move(clamped);
      return interrupted && clamped === events.length ? markEnd(state) : state;
    },
    end: (): RunState => log.stateAt(events.length),
    lastApplied: () => applied,
  };
  initial.forEach(append);
  return log;
}

export type RunLog = ReturnType<typeof createRunLog>;
