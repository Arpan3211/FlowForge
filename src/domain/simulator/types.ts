import type { Json, NodeId, WorkflowGraph } from "@/domain/workflow/types";

/** Time is passed in, so tests run instantly and deterministically. */
export interface Clock {
  now(): number;
  /** Returns a function that cancels the timer. */
  setTimeout(callback: () => void, ms: number): () => void;
}

export type RunErrorCode =
  | "EXPRESSION"
  | "INVALID_INPUT"
  | "HTTP_STATUS"
  | "TIMEOUT"
  | "FORCED"
  | "INTERNAL";

export interface RunError {
  code: RunErrorCode;
  message: string;
}

/** Thrown by a node's simulator to fail the attempt. */
export class RunFailure extends Error {
  override name = "RunFailure";
  constructor(
    readonly code: RunErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface SimulationContext {
  config: Record<string, Json>;
  /** Outputs of the active sources, by node key. */
  input: Record<string, Json>;
  /** Evaluates a template. `item` is set inside a filter. */
  resolve(text: string, item?: Json): Json;
  /** Waits on the run's clock; ends early on cancel or timeout. */
  wait(ms: number): Promise<void>;
}

export interface Simulation {
  output: Json;
  /** The branch taken, for nodes with several outputs. */
  port?: string;
  /** What would have been sent. Nothing ever is. */
  request?: Json;
}

export type Simulate = (context: SimulationContext) => Simulation | Promise<Simulation>;

export type RunSource = { kind: "draft" } | { kind: "version"; version: number };

export type NodeOutcome = "succeeded" | "failed" | "skipped" | "cancelled";
export type SkipReason = "upstreamFailed" | "branchNotTaken" | "unreachable" | "runStopped";
export type CancelReason = "cancelled" | "runTimedOut";
export type RunStatus = "succeeded" | "failed" | "cancelled" | "timedOut";

/** A run option for trying out failure handling. Never saved in a workflow. */
export interface ForcedFailure {
  kind: "error" | "timeout";
  /** How many attempts fail before the node behaves normally. */
  attempts: number;
}

export type RunEventBody =
  | { type: "runStarted"; source: RunSource; graph: WorkflowGraph }
  | { type: "nodeStarted"; nodeId: NodeId; input: Record<string, Json> }
  | { type: "attemptStarted"; nodeId: NodeId; attempt: number }
  | { type: "attemptFailed"; nodeId: NodeId; attempt: number; error: RunError; retryInMs?: number }
  | {
      type: "nodeSucceeded";
      nodeId: NodeId;
      attempt: number;
      output: Json;
      port?: string;
      request?: Json;
    }
  | { type: "nodeFailed"; nodeId: NodeId; error: RunError }
  /** A retry took this node's output from the earlier run. */
  | { type: "nodeReused"; nodeId: NodeId; output: Json; port?: string }
  | { type: "nodeSkipped"; nodeId: NodeId; reason: SkipReason }
  | { type: "nodeCancelled"; nodeId: NodeId; reason: CancelReason }
  | { type: "runFinished"; status: RunStatus };

/** A run is its event log. Secrets are already masked. */
export type RunEvent = RunEventBody & { seq: number; at: number };
