import { describe, expect, it } from "vitest";
import type { NodeCatalog, NodeTypeInfo } from "@/domain/workflow/catalog";
import { graphOf } from "@/domain/workflow/test-fixtures";
import type { NodeId, WorkflowGraph, WorkflowNode } from "@/domain/workflow/types";
import { runWorkflow, type RunOptions } from "./engine";
import { fakeClock } from "./fake-clock";
import { createRunLog } from "./run-log";
import { RunFailure, type RunEvent, type Simulate } from "./types";

/** A node waits `ms`, fails if told to, and echoes `say`. */
const work: Simulate = async ({ config, wait, resolve }) => {
  await wait(Number(config.ms ?? 0));
  if (config.fail) throw new RunFailure("INVALID_INPUT", "boom");
  return { output: { said: resolve(String(config.say ?? "")) } };
};

const types: NodeTypeInfo[] = [
  { type: "start", hasInput: false, outputs: ["out"], simulate: () => ({ output: {} }) },
  { type: "delay", hasInput: true, outputs: ["out"], simulate: work },
  {
    type: "condition",
    hasInput: true,
    outputs: ["true", "false"],
    simulate: ({ config }) => ({ output: {}, port: String(config.take ?? "true") }),
  },
];
const catalog: NodeCatalog = new Map(types.map((info) => [info.type, info]));

/** `links` are "a>b", or "a:false>b" for a named port. The first id is the trigger. */
function flow(ids: string[], links: string[]): WorkflowGraph {
  const pairs = links.map((link) => link.split(">").map((end) => end.split(":")[0]!));
  const graph = graphOf(ids, pairs as [string, string][]);
  node(graph, ids[0]!).type = "start";
  for (const link of links) {
    const [from, to] = link.split(">") as [string, string];
    const [source, port] = from.split(":") as [string, string?];
    if (port) Object.values(graph.edges).find((e) => e.source === source && e.target === to)!.sourcePort = port;
  }
  return graph;
}
const node = (graph: WorkflowGraph, id: string) =>
  (graph.nodes as Record<string, WorkflowNode>)[id]!;
function set(graph: WorkflowGraph, id: string, config: WorkflowNode["config"], policy = {}) {
  node(graph, id).config = config;
  Object.assign(node(graph, id).policy, policy);
}

function start(graph: WorkflowGraph, options: Partial<RunOptions> = {}) {
  const time = fakeClock();
  const controller = new AbortController();
  const events: RunEvent[] = [];
  const done = runWorkflow({
    graph,
    catalog,
    source: { kind: "draft" },
    clock: time.clock,
    signal: controller.signal,
    emit: (event) => events.push(event),
    ...options,
  });
  const outcomes = () =>
    Object.fromEntries([...createRunLog(events).end().nodes].map(([id, n]) => [id, n.status]));
  const of = <T extends RunEvent["type"]>(type: T) =>
    events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);
  return { ...time, controller, events, done, outcomes, of };
}

async function finish(graph: WorkflowGraph, options: Partial<RunOptions> = {}) {
  const run = start(graph, options);
  await run.advance();
  return { ...run, status: await run.done };
}

const reasons = (run: { of: ReturnType<typeof start>["of"] }) =>
  Object.fromEntries(run.of("nodeSkipped").map((e) => [e.nodeId, e.reason]));

describe("a successful run", () => {
  it("runs a chain in order and records a snapshot", async () => {
    const graph = flow(["t", "a", "b"], ["t>a", "a>b"]);
    set(graph, "b", { say: "{{ nodes.a.said }}!" });
    set(graph, "a", { say: "hi" });
    node(graph, "a").sampleOutput = { private: 1 };
    const run = await finish(graph);

    expect(run.status).toBe("succeeded");
    expect(run.of("nodeSucceeded").map((e) => [e.nodeId, e.output])).toEqual([
      ["t", {}],
      ["a", { said: "hi" }],
      ["b", { said: "hi!" }],
    ]);
    expect(run.events.map((e) => e.seq)).toEqual(run.events.map((_, i) => i));
    expect(run.events.at(-1)?.type).toBe("runFinished");
    const [first] = run.of("runStarted");
    expect(first?.graph.nodes["a" as NodeId]).not.toHaveProperty("sampleOutput");
    expect(run.pending()).toBe(0);
  });

  it("gives a join the same input whichever branch finishes first", async () => {
    const inputs = [];
    for (const [first, second] of [[10, 500], [500, 10]]) {
      const graph = flow(["t", "b", "a", "j"], ["t>b", "t>a", "b>j", "a>j"]);
      set(graph, "a", { ms: first!, say: "A" });
      set(graph, "b", { ms: second!, say: "B" });
      const run = await finish(graph);
      inputs.push(JSON.stringify(run.of("nodeStarted").find((e) => e.nodeId === "j")?.input));
    }
    expect(inputs[0]).toBe('{"a":{"said":"A"},"b":{"said":"B"}}');
    expect(inputs[1]).toBe(inputs[0]);
  });
});

describe("branches", () => {
  it("skips the branch not taken, and still runs a join", async () => {
    const graph = flow(["t", "c", "yes", "no", "j"], ["t>c", "c:true>yes", "c:false>no", "yes>j", "no>j"]);
    node(graph, "c").type = "condition";
    const run = await finish(graph);

    expect(run.status).toBe("succeeded");
    expect(reasons(run)).toEqual({ no: "branchNotTaken" });
    expect(run.outcomes().j).toBe("succeeded");
    expect(Object.keys(run.of("nodeStarted").at(-1)!.input)).toEqual(["yes"]);
  });

  it("skips nodes the trigger cannot reach", async () => {
    const run = await finish(flow(["t", "a", "b"], ["a>b"]));
    expect(reasons(run)).toEqual({ a: "unreachable", b: "unreachable" });
    expect(run.status).toBe("succeeded");
  });
});

describe("failure", () => {
  it("skips everything downstream, including a join, and finishes other branches", async () => {
    const graph = flow(
      ["t", "bad", "ok", "j", "after", "other"],
      ["t>bad", "t>ok", "bad>j", "ok>j", "j>after", "ok>other"],
    );
    set(graph, "bad", { fail: true });
    set(graph, "ok", { ms: 200 });
    const run = await finish(graph);

    expect(run.status).toBe("failed");
    expect(run.outcomes()).toMatchObject({ bad: "failed", ok: "succeeded", other: "succeeded" });
    expect(reasons(run)).toEqual({ j: "upstreamFailed", after: "upstreamFailed" });
  });

  it("fails a node whose expression cannot be resolved", async () => {
    const graph = flow(["t", "a"], ["t>a"]);
    set(graph, "a", { say: "{{ nodes.gone }}" });
    const run = await finish(graph);
    expect(run.of("nodeFailed")[0]?.error.code).toBe("EXPRESSION");
  });
});

describe("retry and timeout", () => {
  it("retries after the backoff, up to the attempt limit", async () => {
    const graph = flow(["t", "a"], ["t>a"]);
    set(graph, "a", { fail: true }, { maxAttempts: 3, backoffMs: 100 });
    const run = await finish(graph);

    expect(run.of("attemptStarted").filter((e) => e.nodeId === "a").map((e) => e.at)).toEqual([0, 100, 200]);
    expect(run.of("attemptFailed").map((e) => e.retryInMs)).toEqual([100, 100, undefined]);
    expect(run.of("nodeFailed")).toHaveLength(1);
  });

  it("succeeds when a forced failure stops after the first attempt", async () => {
    const graph = flow(["t", "a"], ["t>a"]);
    set(graph, "a", {}, { maxAttempts: 2 });
    const before = structuredClone(graph);
    const forced = new Map([["a" as NodeId, { kind: "error" as const, attempts: 1 }]]);
    const run = await finish(graph, { forced });

    expect(run.status).toBe("succeeded");
    expect(run.of("attemptFailed")[0]?.error.code).toBe("FORCED");
    expect(graph).toEqual(before);
  });

  it("treats exceeding the node timeout as a retryable failure", async () => {
    const graph = flow(["t", "a"], ["t>a"]);
    set(graph, "a", { ms: 5000 }, { timeoutMs: 100, maxAttempts: 2, backoffMs: 10 });
    const run = await finish(graph);

    expect(run.of("attemptFailed").map((e) => e.error.code)).toEqual(["TIMEOUT", "TIMEOUT"]);
    expect(run.status).toBe("failed");
    expect(run.of("nodeCancelled")).toEqual([]);
    expect(run.pending()).toBe(0);
  });

  it("allows work that takes exactly the timeout", async () => {
    const graph = flow(["t", "a"], ["t>a"]);
    set(graph, "a", { ms: 100 }, { timeoutMs: 100 });
    expect((await finish(graph)).status).toBe("succeeded");
  });

  it("can force a timeout", async () => {
    const graph = flow(["t", "a"], ["t>a"]);
    const forced = new Map([["a" as NodeId, { kind: "timeout" as const, attempts: 1 }]]);
    const run = await finish(graph, { forced });
    expect(run.of("nodeFailed")[0]?.error.code).toBe("TIMEOUT");
  });
});

describe("stopping a run", () => {
  const graph = () => flow(["t", "a", "b", "c"], ["t>a", "a>b", "t>c"]);

  /** Cancels at `at`, then checks nothing more is ever reported. */
  async function cancelAt(g: WorkflowGraph, at: number) {
    const run = start(g);
    await run.advance(at);
    run.controller.abort();
    const length = run.events.length;
    await run.advance();

    expect(await run.done).toBe("cancelled");
    expect(run.events).toHaveLength(length);
    expect(run.events.at(-1)).toMatchObject({ type: "runFinished", status: "cancelled" });
    expect(run.pending()).toBe(0);
    return run;
  }

  it("cancels a node inside a delay and skips what has not started", async () => {
    const g = graph();
    set(g, "a", { ms: 1000 }, { timeoutMs: 5000 });
    const run = await cancelAt(g, 50);

    expect(run.of("nodeCancelled")).toMatchObject([{ nodeId: "a", reason: "cancelled" }]);
    expect(reasons(run)).toEqual({ b: "runStopped" });
    expect(run.outcomes().c).toBe("succeeded");
  });

  it("cancels a node waiting to retry", async () => {
    const g = graph();
    set(g, "a", { fail: true }, { maxAttempts: 3, backoffMs: 1000 });
    const run = await cancelAt(g, 500);

    expect(run.of("attemptStarted").filter((e) => e.nodeId === "a")).toHaveLength(1);
    expect(run.of("nodeCancelled").map((e) => e.nodeId)).toEqual(["a"]);
    expect(run.of("nodeFailed")).toEqual([]);
  });

  it("skips everything when cancelled before it starts", async () => {
    const controller = new AbortController();
    controller.abort();
    const run = await finish(graph(), { signal: controller.signal });

    expect(run.status).toBe("cancelled");
    expect(run.of("nodeStarted")).toEqual([]);
    expect(run.of("nodeSkipped")).toHaveLength(4);
  });

  it("times the whole run out", async () => {
    const g = graph();
    set(g, "a", { ms: 1000 }, { timeoutMs: 5000 });
    const run = start(g, { timeoutMs: 300 });
    await run.advance(400);
    run.controller.abort();
    await run.advance();

    expect(await run.done).toBe("timedOut");
    expect(run.of("nodeCancelled")).toMatchObject([{ reason: "runTimedOut" }]);
    expect(run.of("runFinished")).toHaveLength(1);
  });
});
