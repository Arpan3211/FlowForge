import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { NodeCatalog, NodeTypeInfo } from "./catalog";
import { graphOf } from "./test-fixtures";
import type { WorkflowGraph, WorkflowNode } from "./types";
import { validateWorkflow } from "./validation";
import { restoredGraph, sameAsVersion, withoutSamples } from "./versions";

const types: NodeTypeInfo[] = [
  { type: "start", hasInput: false, outputs: ["out"] },
  {
    type: "delay",
    hasInput: true,
    outputs: ["out"],
    configSchema: z.object({ text: z.string().min(1, "Enter text"), extra: z.string() }),
    defaults: { text: "fine", extra: "" },
    literalKeys: ["extra"],
    inactiveKeys: (config) => (config.text === "off" ? ["extra"] : []),
  },
  { type: "condition", hasInput: true, outputs: ["true", "false"] },
];
const catalog: NodeCatalog = new Map(types.map((info) => [info.type, info]));

/** A graph whose first node is a trigger. */
function flow(ids: string[], links: [string, string][] = []): WorkflowGraph {
  const graph = graphOf(ids, links);
  node(graph, ids[0]!).type = "start";
  return graph;
}
const node = (graph: WorkflowGraph, id: string) =>
  (graph.nodes as Record<string, WorkflowNode>)[id]!;
const found = (graph: WorkflowGraph) =>
  validateWorkflow(graph, catalog).map(
    (issue) => [issue.severity, issue.code, issue.nodeId] as const,
  );

describe("validateWorkflow", () => {
  it("accepts a connected workflow with one trigger", () => {
    expect(found(flow(["a", "b"], [["a", "b"]]))).toEqual([]);
  });

  it("requires a trigger", () => {
    expect(found(graphOf([]))).toEqual([["error", "noTrigger", undefined]]);
  });

  it("refuses a second trigger, marking both", () => {
    const graph = flow(["a", "b"]);
    node(graph, "b").type = "start";
    expect(found(graph)).toEqual([
      ["error", "manyTriggers", "a"],
      ["error", "manyTriggers", "b"],
    ]);
  });

  it("refuses an unknown node type", () => {
    const graph = flow(["a", "b"], [["a", "b"]]);
    node(graph, "b").type = "nope";
    expect(found(graph)).toEqual([["error", "unknownType", "b"]]);
  });

  it("reports an invalid setting with its path", () => {
    const graph = flow(["a", "b"], [["a", "b"]]);
    node(graph, "b").config = { text: "" };
    expect(validateWorkflow(graph, catalog)).toEqual([
      {
        severity: "error",
        code: "invalidSetting",
        message: "Enter text",
        nodeId: "b",
        path: ["text"],
      },
    ]);
  });

  it("errors on a reference to a missing node or one that does not run first", () => {
    const graph = flow(["a", "b", "c"], [["a", "b"], ["a", "c"]]);
    node(graph, "b").config = { text: "{{ nodes.gone }} {{ nodes.c }} {{ nodes.a }}" };
    expect(found(graph)).toEqual([
      ["error", "missingReference", "b"],
      ["error", "notUpstream", "b"],
    ]);
  });

  it("warns when a referenced node might be skipped", () => {
    const graph = flow(["a", "if", "x", "y"], [["a", "if"], ["if", "x"], ["if", "y"], ["x", "y"]]);
    node(graph, "if").type = "condition";
    for (const edge of Object.values(graph.edges)) {
      if (edge.source === "if") edge.sourcePort = edge.target === "x" ? "true" : "false";
    }
    node(graph, "y").config = { text: "{{ nodes.x }}" };
    expect(found(graph)).toEqual([["warning", "maybeSkipped", "y"]]);
  });

  it("warns about a node the trigger does not lead to", () => {
    expect(found(flow(["a", "b"]))).toEqual([["warning", "unreachable", "b"]]);
  });

  it("ignores text that is never evaluated", () => {
    const graph = flow(["a", "b"], [["a", "b"]]);
    node(graph, "b").config = { extra: "{{ nodes.gone }}" };
    expect(found(graph)).toEqual([]);
  });
});

describe("versions", () => {
  it("leaves sample output out, and keeps the draft's when restoring", () => {
    const draft = graphOf(["a"]);
    node(draft, "a").sampleOutput = { token: "x" };
    const published = withoutSamples(draft);

    expect(node(published, "a")).not.toHaveProperty("sampleOutput");
    expect(sameAsVersion(draft, published)).toBe(true);
    expect(node(restoredGraph(draft, published), "a").sampleOutput).toEqual({ token: "x" });

    node(draft, "a").name = "Changed";
    expect(sameAsVersion(draft, published)).toBe(false);
  });
});
