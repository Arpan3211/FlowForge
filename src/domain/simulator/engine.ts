import { evaluate, type Scope } from "@/domain/expressions/evaluate";
import { evaluateTemplate, parseTemplate } from "@/domain/expressions/template";
import { upstreamOrder } from "@/domain/workflow/analysis";
import type { NodeCatalog } from "@/domain/workflow/catalog";
import { isSensitiveEntry } from "@/domain/workflow/headers";
import type { Json, NodeId, WorkflowEdge, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";
import { withoutSamples } from "@/domain/workflow/versions";
import { createRedactor } from "./redact";
import type { Reuse } from "./retry";
import { taintedOutputs, valueAt } from "./taint";
import {
  RunFailure,
  type CancelReason,
  type Clock,
  type ForcedFailure,
  type NodeOutcome,
  type RunError,
  type RunEvent,
  type RunEventBody,
  type RunSource,
  type RunStatus,
  type Simulation,
  type SkipReason,
} from "./types";

export const DEFAULT_RUN_TIMEOUT_MS = 5 * 60_000;

export interface RunOptions {
  /** Must have passed validation: one trigger and no errors. */
  graph: WorkflowGraph;
  catalog: NodeCatalog;
  source: RunSource;
  clock: Clock;
  signal: AbortSignal;
  emit: (event: RunEvent) => void;
  forced?: ReadonlyMap<NodeId, ForcedFailure>;
  timeoutMs?: number;
  /** Results from an earlier run of this graph, for retry. */
  reuse?: ReadonlyMap<NodeId, Reuse>;
  /**
   * Receives each real output, for retrying within this session. Events carry
   * masked copies; this must never be stored or shown.
   */
  remember?: (id: NodeId, result: Reuse) => void;
}

interface NodeState {
  outcome?: NodeOutcome;
  reason?: SkipReason;
  started: boolean;
  output?: Json;
  port?: string | undefined;
}

/** A timer that rejects when the signal aborts, so nothing is left waiting. */
function sleep(clock: Clock, ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const abort = () => {
      cancel();
      reject(signal.reason);
    };
    const cancel = clock.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

const toRunError = (error: unknown): RunError =>
  error instanceof RunFailure
    ? { code: error.code, message: error.message }
    : { code: "INTERNAL", message: "The simulator failed on this node." };

function group(edges: WorkflowEdge[], end: "source" | "target") {
  const groups = new Map<NodeId, WorkflowEdge[]>();
  for (const edge of edges) {
    const list = groups.get(edge[end]);
    if (list) list.push(edge);
    else groups.set(edge[end], [edge]);
  }
  return groups;
}

/**
 * Simulates one run. It reports only through events, makes no network calls, and
 * resolves once `runFinished` has been emitted. See docs/execution.md.
 */
export function runWorkflow(options: RunOptions): Promise<RunStatus> {
  const { graph, catalog, source, clock, signal, emit, forced } = options;
  const nodes = Object.values(graph.nodes) as WorkflowNode[];
  const edges = Object.values(graph.edges) as WorkflowEdge[];
  const incoming = group(edges, "target");
  const outgoing = group(edges, "source");
  const states = new Map<NodeId, NodeState>(nodes.map((node) => [node.id, { started: false }]));
  const stateOf = (id: NodeId) => states.get(id)!;
  const stopper = new AbortController();
  const redactor = createRedactor();
  const tainted = taintedOutputs(graph, catalog);
  let ended = false;
  let seq = 0;
  let finish: (status: RunStatus) => void;
  let cancelRunTimer = () => {};

  const log = (body: RunEventBody) => {
    if (!ended) emit({ ...body, seq: seq++, at: clock.now() });
  };
  const safe = (value: Json) => redactor.redact(value);
  const safeError = (error: RunError) => ({ ...error, message: redactor.redactText(error.message) });
  const configOf = (node: WorkflowNode): Record<string, Json> => ({
    ...catalog.get(node.type)?.defaults,
    ...node.config,
  });
  const protect = (id: NodeId, output: Json) => {
    for (const path of tainted.get(id) ?? []) redactor.add(valueAt(output, path) ?? null);
  };

  /** Secrets that are already known from the settings. */
  function protectSettings() {
    for (const node of nodes) {
      // Sensitive headers, and sensitive names inside mock JSON.
      redactor.collect(node.config);
      const info = catalog.get(node.type);
      // Outputs that depend only on settings, such as a webhook's payload.
      if (tainted.has(node.id) && info?.sample) {
        protect(node.id, info.sample(configOf(node), () => null));
      }
    }
  }

  function scopeFor(id: NodeId): Scope {
    const outputs = new Map<string, Json>();
    for (const other of upstreamOrder(graph, id)) {
      const output = stateOf(other).output;
      if (other !== id && output !== undefined) outputs.set(graph.nodes[other]!.key, output);
    }
    return { nodes: outputs };
  }

  /** Remembers what this node is about to put into sensitive headers. */
  function protectHeaders(node: WorkflowNode, scope: Scope) {
    for (const key of catalog.get(node.type)?.headerKeys ?? []) {
      const rows = node.config[key];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!isSensitiveEntry(row)) continue;
        const text = (row as { value?: Json }).value;
        if (typeof text !== "string") continue;
        const whole = evaluateTemplate(text, scope);
        if (whole.ok) redactor.add(whole.value);
        const parsed = parseTemplate(text);
        for (const part of parsed.ok ? parsed.value : []) {
          if (typeof part === "string") continue;
          try {
            redactor.add(evaluate(part, scope));
          } catch {
            // The node itself reports what is wrong with the expression.
          }
        }
      }
    }
  }

  async function attempt(
    node: WorkflowNode,
    number: number,
    input: Record<string, Json>,
  ): Promise<Simulation> {
    const own = new AbortController();
    const active = AbortSignal.any([stopper.signal, own.signal]);
    const wait = (ms: number) => sleep(clock, ms, active);
    const force = forced?.get(node.id);

    const work = async (): Promise<Simulation> => {
      if (force && number <= force.attempts) {
        if (force.kind === "error") throw new RunFailure("FORCED", "Failure forced for this run.");
        // Never finishes, so the node's own timeout ends the attempt.
        return new Promise<never>(() => {});
      }
      const simulate = catalog.get(node.type)?.simulate;
      if (!simulate) throw new RunFailure("INTERNAL", `"${node.type}" cannot be simulated.`);
      const scope = scopeFor(node.id);
      protectHeaders(node, scope);
      return simulate({
        config: configOf(node),
        input,
        wait,
        resolve(text, item) {
          const result = evaluateTemplate(text, { ...scope, item });
          if (!result.ok) throw new RunFailure("EXPRESSION", result.error);
          return result.value;
        },
      });
    };

    const { timeoutMs } = node.policy;
    // One more millisecond: finishing exactly on the limit is not exceeding it.
    const deadline = wait(timeoutMs + 1).then((): never => {
      throw new RunFailure("TIMEOUT", `Took longer than ${timeoutMs} ms.`);
    });
    try {
      return await Promise.race([work(), deadline]);
    } finally {
      own.abort();
    }
  }

  async function runNode(node: WorkflowNode, input: Record<string, Json>) {
    const state = stateOf(node.id);
    const { maxAttempts, backoffMs } = node.policy;

    for (let number = 1; ; number++) {
      log({ type: "attemptStarted", nodeId: node.id, attempt: number });
      try {
        const result = await attempt(node, number, input);
        if (ended) return;
        state.outcome = "succeeded";
        state.output = result.output;
        state.port = result.port;
        options.remember?.(node.id, {
          output: result.output,
          ...(result.port !== undefined && { port: result.port }),
        });
        protect(node.id, result.output);
        log({
          type: "nodeSucceeded",
          nodeId: node.id,
          attempt: number,
          output: safe(result.output),
          ...(result.port !== undefined && { port: result.port }),
          ...(result.request !== undefined && { request: safe(result.request) }),
        });
        break;
      } catch (thrown) {
        if (ended || stopper.signal.aborted) return;
        const error = safeError(toRunError(thrown));
        const again = number < maxAttempts;
        log({
          type: "attemptFailed",
          nodeId: node.id,
          attempt: number,
          error,
          ...(again && { retryInMs: backoffMs }),
        });
        if (!again) {
          state.outcome = "failed";
          log({ type: "nodeFailed", nodeId: node.id, error });
          break;
        }
        try {
          await sleep(clock, backoffMs, stopper.signal);
        } catch {
          return;
        }
      }
    }
    advance((outgoing.get(node.id) ?? []).map((edge) => edge.target));
  }

  /** Starts or skips whatever has become ready. */
  function advance(candidates: NodeId[]) {
    const ready: [WorkflowNode, Record<string, Json>][] = [];
    // Skipping makes more nodes ready, so the list grows while it is walked.
    for (const id of candidates) {
      const state = stateOf(id);
      const edgesIn = incoming.get(id) ?? [];
      if (state.started || state.outcome) continue;
      if (edgesIn.some((edge) => !stateOf(edge.source).outcome)) continue;

      const failed = edgesIn.some((edge) => {
        const from = stateOf(edge.source);
        return from.outcome === "failed" || from.reason === "upstreamFailed";
      });
      const active = edgesIn.filter((edge) => {
        const from = stateOf(edge.source);
        return from.outcome === "succeeded" && (from.port ?? edge.sourcePort) === edge.sourcePort;
      });
      if (failed || (edgesIn.length > 0 && active.length === 0)) {
        skip(id, failed ? "upstreamFailed" : "branchNotTaken");
        candidates.push(...(outgoing.get(id) ?? []).map((edge) => edge.target));
        continue;
      }
      state.started = true;
      // Keyed by source key in sorted order, whichever branch finished first.
      const input = Object.fromEntries(
        active
          .map((edge): [string, Json] => [graph.nodes[edge.source]!.key, stateOf(edge.source).output!])
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
      ready.push([graph.nodes[id]!, input]);
    }

    // Everything is marked before any node runs.
    for (const [node, input] of ready) {
      log({ type: "nodeStarted", nodeId: node.id, input: safe(input) as Record<string, Json> });
      void runNode(node, input);
    }
    if (nodes.every((node) => stateOf(node.id).outcome)) {
      const failed = nodes.some((node) => stateOf(node.id).outcome === "failed");
      end(failed ? "failed" : "succeeded");
    }
  }

  function skip(id: NodeId, reason: SkipReason) {
    Object.assign(stateOf(id), { outcome: "skipped", reason });
    log({ type: "nodeSkipped", nodeId: id, reason });
  }

  function stop(reason: CancelReason) {
    if (ended) return;
    for (const node of nodes) {
      const state = stateOf(node.id);
      if (state.outcome) continue;
      if (state.started) {
        state.outcome = "cancelled";
        log({ type: "nodeCancelled", nodeId: node.id, reason });
      } else skip(node.id, "runStopped");
    }
    end(reason === "cancelled" ? "cancelled" : "timedOut");
    // Ends every delay, retry wait and attempt still in progress.
    stopper.abort();
  }

  const onAbort = () => stop("cancelled");

  function end(status: RunStatus) {
    if (ended) return;
    log({ type: "runFinished", status });
    ended = true;
    cancelRunTimer();
    signal.removeEventListener("abort", onAbort);
    finish(status);
  }

  return new Promise((resolve) => {
    finish = resolve;
    protectSettings();
    // Before anything is logged, so that no earlier event carries a copy.
    for (const [id, result] of options.reuse ?? []) {
      redactor.collect(result.output);
      protect(id, result.output);
    }
    const snapshot = withoutSamples(graph);
    log({
      type: "runStarted",
      source,
      graph: {
        nodes: Object.fromEntries(
          (Object.values(snapshot.nodes) as WorkflowNode[]).map((node) => [
            node.id,
            { ...node, config: safe(node.config) as WorkflowNode["config"] },
          ]),
        ) as WorkflowGraph["nodes"],
        edges: snapshot.edges,
      },
    });
    if (signal.aborted) return stop("cancelled");
    signal.addEventListener("abort", onAbort, { once: true });
    cancelRunTimer = clock.setTimeout(
      () => stop("runTimedOut"),
      options.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS,
    );

    const triggers = nodes.filter((node) => catalog.get(node.type)?.hasInput === false);
    const reached = new Set(triggers.map((node) => node.id));
    for (const id of reached) for (const edge of outgoing.get(id) ?? []) reached.add(edge.target);
    for (const node of nodes) if (!reached.has(node.id)) skip(node.id, "unreachable");
    for (const [id, result] of options.reuse ?? []) {
      if (!reached.has(id)) continue;
      Object.assign(stateOf(id), { outcome: "succeeded", ...result });
      options.remember?.(id, result);
      log({
        type: "nodeReused",
        nodeId: id,
        output: safe(result.output),
        ...(result.port !== undefined && { port: result.port }),
      });
    }
    advance([...reached]);
  });
}
