import { describe, expect, it } from "vitest";
import { preparePaste } from "./clipboard";
import { createNode } from "./factory";
import { referenceProblems } from "./references";
import { defaultSample, sampleScope } from "./samples";
import { graphOf, testCatalog } from "./test-fixtures";
import type { NodeId, WorkflowGraph, WorkflowNode } from "./types";

const id = (value: string) => value as NodeId;
const node = (graph: WorkflowGraph, name: string) => graph.nodes[id(name)] as WorkflowNode;

/** trigger → choose; choose(true) → yes, choose(false) → no; both → join. */
function branching() {
  const graph = graphOf(
    ["trigger", "choose", "yes", "no", "join", "side", "other"],
    [["trigger", "choose"], ["choose", "yes"], ["choose", "no"], ["yes", "join"], ["no", "join"], ["trigger", "side"], ["side", "join"]],
  );
  node(graph, "choose").type = "condition";
  Object.values(graph.edges).forEach((edge) => {
    if (edge.source === "choose") edge.sourcePort = edge.target === "yes" ? "true" : "false";
  });
  return graph;
}
const warn = (graph: WorkflowGraph, from: string, text: string) =>
  referenceProblems(graph, testCatalog, id(from), text).map((found) => found.message);

describe("reference warnings", () => {
  it("accepts nodes that always run first, including parallel branches", () => {
    const text = "{{ nodes.trigger.a }} {{ nodes.choose.b }} {{ nodes.side.c }}";
    expect(warn(branching(), "join", text)).toEqual([]);
  });

  it("warns when a branch may not be taken", () => {
    expect(warn(branching(), "join", "{{ nodes.yes.a }}")).toEqual([
      '"YES" might be skipped when this node runs.',
    ]);
  });

  it("is certain inside one branch", () => {
    const graph = graphOf(["c", "a", "b"], [["c", "a"], ["a", "b"]]);
    node(graph, "c").type = "condition";
    Object.values(graph.edges).find((edge) => edge.source === "c")!.sourcePort = "true";
    expect(warn(graph, "b", "{{ nodes.a.x }} {{ nodes.c.y }}")).toEqual([]);
  });

  it("warns about nodes that are not upstream, or gone", () => {
    expect(warn(branching(), "yes", "{{ nodes.no.a }} {{ nodes.join.b }}")).toEqual([
      '"NO" does not run before this node.',
      '"JOIN" does not run before this node.',
    ]);
    expect(warn(branching(), "join", "{{ nodes.gone.a }}")).toEqual([
      'No node has the key "gone". It may have been deleted.',
    ]);
  });
});

describe("keys and references", () => {
  const withReference = () => {
    const graph = graphOf(["a", "b"], [["a", "b"]]);
    node(graph, "a").key = "delay_1";
    node(graph, "b").key = "delay_2";
    node(graph, "b").config = { note: "{{ nodes.delay_1.x }} {{ nodes.delay_3.x }}" };
    return graph;
  };

  it("never gives a new node a key that something still points at", () => {
    const fresh = createNode(withReference(), { type: "delay", defaultName: "D", defaults: {} }, { x: 0, y: 0 }, () => "n");
    expect(fresh.key).toBe("delay_4");
  });

  it("points pasted references at the pasted copies", () => {
    const graph = withReference();
    let n = 0;
    const { nodes } = preparePaste(graph, graph, () => `new${++n}`);
    expect(nodes.map((copy) => copy.key)).toEqual(["delay_4", "delay_5"]);
    expect(nodes[1]!.config.note).toBe("{{ nodes.delay_4.x }} {{ nodes.delay_3.x }}");
  });

  it("gives a cut node its old key back", () => {
    const graph = withReference();
    const { a, ...rest } = graph.nodes as Record<string, WorkflowNode>;
    const { nodes } = preparePaste(
      { nodes: rest, edges: {} },
      { nodes: { [id("a")]: a! }, edges: {} },
      () => "n",
    );
    expect(nodes[0]!.key).toBe("delay_1");
  });
});

describe("sample data", () => {
  const catalog = new Map(testCatalog);
  catalog.set("delay", {
    type: "delay",
    hasInput: true,
    outputs: ["out"],
    sample: (config, resolve) => ({ value: resolve(String(config.from ?? "")) }),
  });
  const graph = graphOf(["a", "b", "c"], [["a", "b"], ["b", "c"]]);
  node(graph, "a").sampleOutput = { n: 1 };
  node(graph, "b").config = { from: "{{ nodes.a.n + 1 }}" };

  it("derives defaults through upstream samples and prefers overrides", () => {
    const scope = sampleScope(graph, catalog, id("c"));
    expect(Object.fromEntries(scope.nodes)).toEqual({ a: { n: 1 }, b: { value: 2 } });
    expect(defaultSample(graph, catalog, id("a"))).toEqual({ value: "" });
  });
});
