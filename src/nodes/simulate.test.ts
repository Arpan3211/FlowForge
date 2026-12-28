import { describe, expect, it, vi } from "vitest";
import { runWorkflow, type RunOptions } from "@/domain/simulator/engine";
import { planRetry, type Reuse } from "@/domain/simulator/retry";
import { fakeClock } from "@/domain/simulator/fake-clock";
import type { RunEvent } from "@/domain/simulator/types";
import { createNode } from "@/domain/workflow/factory";
import { emptyGraph, type NodeId, type WorkflowGraph, type WorkflowNode } from "@/domain/workflow/types";
import { validateWorkflow } from "@/domain/workflow/validation";
import { nodeRegistry } from "./registry";

/** A chain of real nodes, each given the settings listed. */
function chain(...steps: [type: string, config: WorkflowNode["config"]][]): WorkflowGraph {
  const graph = emptyGraph();
  let previous: NodeId | undefined;
  let count = 0;
  for (const [type, config] of steps) {
    const { defaults } = nodeRegistry.get(type)!;
    const node = createNode(
      graph,
      { type, defaults, defaultName: type },
      { x: 0, y: 0 },
      () => `id${count++}`,
    );
    node.config = { ...node.config, ...config };
    graph.nodes[node.id] = node;
    if (previous) {
      const id = `e${count}`;
      Object.assign(graph.edges, {
        [id]: { id, source: previous, target: node.id, sourcePort: portOf(graph, previous) },
      });
    }
    previous = node.id;
  }
  return graph;
}
const portOf = (graph: WorkflowGraph, id: NodeId) =>
  nodeRegistry.get(graph.nodes[id]!.type)!.outputs[0]!;

async function run(graph: WorkflowGraph) {
  expect(validateWorkflow(graph, nodeRegistry).filter((i) => i.severity === "error")).toEqual([]);
  const time = fakeClock();
  const events: RunEvent[] = [];
  const done = runWorkflow({
    graph,
    catalog: nodeRegistry,
    source: { kind: "draft" },
    clock: time.clock,
    signal: new AbortController().signal,
    emit: (event) => events.push(event),
  });
  await time.advance();
  const succeeded = events.flatMap((e) => (e.type === "nodeSucceeded" ? [e] : []));
  return { status: await done, events, succeeded, log: JSON.stringify(events) };
}

describe("node behaviour", () => {
  it("passes data through every node type without touching the network", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const { status, succeeded } = await run(
      chain(
        ["webhook", { samplePayload: '{"people":[{"name":"ada","age":36},{"name":"kid","age":9}]}' }],
        ["filter", { list: "{{ nodes.webhook_1.people }}", left: "{{ item.age }}", operator: "greaterThan", right: "18" }],
        ["condition", { left: "{{ nodes.filter_1.count }}", operator: "equals", right: "1" }],
        ["transform", { fields: [{ name: "who", value: "{{ upper(nodes.filter_1.items[0].name) }}" }] }],
        ["delay", { durationMs: 50 }],
        ["http_request", { method: "POST", url: "https://api.example.com/{{ nodes.transform_1.who }}", body: "{{ nodes.transform_1 }}" }],
        ["email", { to: "ada@example.com", subject: "Hi {{ nodes.transform_1.who }}" }],
      ),
    );

    expect(status).toBe("succeeded");
    expect(succeeded.map((e) => e.output)).toEqual([
      expect.anything(),
      { items: [{ name: "ada", age: 36 }], count: 1 },
      { result: true },
      { who: "ADA" },
      { waitedMs: 50 },
      { status: 200, body: { ok: true } },
      { sent: true, to: "ada@example.com", subject: "Hi ADA" },
    ]);
    expect(succeeded.at(-2)?.request).toEqual({
      method: "POST",
      url: "https://api.example.com/ADA",
      headers: [],
      body: '{"who":"ADA"}',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails on an error status from the mock response", async () => {
    const { status, events } = await run(chain(["manual_trigger", {}], ["http_request", { mockStatus: 503 }]));
    expect(status).toBe("failed");
    expect(events).toContainEqual(expect.objectContaining({ error: expect.objectContaining({ code: "HTTP_STATUS" }) }));
  });
});

describe("secrets never reach the run log", () => {
  it("masks a literal header, and copies of its value elsewhere", async () => {
    const { log, status } = await run(
      chain(
        ["webhook", { samplePayload: '{"echo":"literal-secret-1"}' }],
        ["http_request", {
          headers: [{ name: "Authorization", value: "Bearer literal-secret-1" }],
          mockBody: '{"received":"Bearer literal-secret-1","headers":{"Set-Cookie":"session=abc123"}}',
        }],
        ["email", { to: "ada@example.com", subject: "s", body: "{{ nodes.http_request_1.body }}" }],
      ),
    );
    expect(status).toBe("succeeded");
    expect(log).not.toContain("literal-secret-1");
    expect(log).not.toContain("abc123");
  });

  it("masks a value that flows into a header, from the node that first produces it", async () => {
    const { log, status } = await run(
      chain(
        ["webhook", { samplePayload: '{"auth":{"t":"flowing-secret-2"},"name":"Ada"}' }],
        ["transform", { fields: [
          { name: "bearer", value: "{{ upper(nodes.webhook_1.auth.t) }}" },
          { name: "who", value: "{{ nodes.webhook_1.name }}" },
        ] }],
        ["http_request", { headers: [{ name: "X-Api-Key", value: "Key {{ nodes.transform_1.bearer }}" }] }],
      ),
    );
    expect(status).toBe("succeeded");
    expect(log.toLowerCase()).not.toContain("flowing-secret-2");
    // Only what feeds the header is hidden.
    expect(log).toContain("Ada");
  });

  it("masks it in error messages too", async () => {
    const { log, status } = await run(
      chain(
        ["webhook", { samplePayload: '{"t":"erroring-secret-3"}' }],
        ["http_request", {
          url: "{{ nodes.webhook_1.t }}",
          headers: [{ name: "Authorization", value: "{{ nodes.webhook_1.t }}" }],
        }],
      ),
    );
    expect(status).toBe("failed");
    expect(log).not.toContain("erroring-secret-3");
  });

  it("masks by field name at any depth, while the run uses the real values", async () => {
    const payload = {
      message: "copy: named-secret-4",
      user: { password: "named-secret-4", profile: [{ apiKey: "named-secret-5" }] },
      cookie: 987654,
      pin: { secret: "42" },
      hasToken: false,
    };
    const { log, status, succeeded } = await run(
      chain(
        ["webhook", { samplePayload: JSON.stringify(payload) }],
        ["condition", { left: "{{ nodes.webhook_1.user.password }}", right: "named-secret-4" }],
        ["transform", { fields: [{ name: "size", value: "{{ length(nodes.webhook_1.user.password) }}" }] }],
        ["email", { to: "ada@example.com", subject: "{{ nodes.webhook_1.user.profile[0].apiKey }}" }],
      ),
    );

    expect(status).toBe("succeeded");
    // The workflow itself saw the real password.
    expect(succeeded[1]?.output).toEqual({ result: true });
    expect(succeeded[2]?.output).toEqual({ size: 14 });
    for (const secret of ["named-secret-4", "named-secret-5", "987654", '"42"']) {
      expect(log).not.toContain(secret);
    }
  });
});

describe("retry", () => {
  const graph = (secret: boolean) =>
    chain(
      ["webhook", { samplePayload: JSON.stringify(secret ? { token: "retry-secret-9" } : { n: 7 }) }],
      ["transform", { fields: [{ name: "n", value: secret ? "{{ nodes.webhook_1.token }}" : "{{ nodes.webhook_1.n }}" }] }],
      ["delay", { durationMs: 1 }],
    );

  async function attempt(g: WorkflowGraph, options: Partial<RunOptions> = {}) {
    const time = fakeClock();
    const events: RunEvent[] = [];
    const outputs = new Map<NodeId, Reuse>();
    const done = runWorkflow({
      graph: g,
      catalog: nodeRegistry,
      source: { kind: "draft" },
      clock: time.clock,
      signal: new AbortController().signal,
      emit: (event) => events.push(event),
      remember: (id, result) => outputs.set(id, result),
      ...options,
    });
    await time.advance();
    return { status: await done, events, raw: { graph: g, outputs } };
  }
  const inputOfDelay = (events: RunEvent[]) =>
    events.find((e) => e.type === "nodeStarted" && e.nodeId.endsWith("2"));
  const failDelay = (g: WorkflowGraph) => ({
    forced: new Map([
      [Object.values(g.nodes).find((n) => n.type === "delay")!.id, { kind: "error" as const, attempts: 9 }],
    ]),
  });

  it("reruns only what did not succeed, with the same input", async () => {
    const g = graph(false);
    const first = await attempt(g, failDelay(g));
    const plan = planRetry(first.events, nodeRegistry);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const second = await attempt(plan.graph, { reuse: plan.reuse });

    expect(second.status).toBe("succeeded");
    expect(second.events.filter((e) => e.type === "nodeReused")).toHaveLength(2);
    expect(second.events.filter((e) => e.type === "nodeStarted")).toHaveLength(1);
    expect(inputOfDelay(second.events)).toMatchObject({ input: { transform_1: { n: 7 } } });
  });

  it("refuses without the real values, and never sends the mask", async () => {
    const g = graph(true);
    const first = await attempt(g, failDelay(g));
    expect(planRetry(first.events, nodeRegistry)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("masked"),
    });
  });

  it("uses the real values while they are still in memory, and still masks the log", async () => {
    const g = graph(true);
    const first = await attempt(g, failDelay(g));
    const plan = planRetry(first.events, nodeRegistry, first.raw);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const second = await attempt(plan.graph, { reuse: plan.reuse });

    expect([...second.raw.outputs.values()]).toContainEqual({ output: { n: "retry-secret-9" } });
    expect(JSON.stringify(second.events)).not.toContain("retry-secret-9");
  });
});
