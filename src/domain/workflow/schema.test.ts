import { describe, expect, it } from "vitest";
import { workflowGraphSchema } from "./schema";
import { graphOf } from "./test-fixtures";

const errorsFor = (graph: unknown) =>
  workflowGraphSchema.safeParse(graph).error?.issues.map((issue) => issue.message) ?? [];

describe("workflowGraphSchema", () => {
  const valid = graphOf(["a", "b"], [["a", "b"]]);
  const nodeA = Object.values(valid.nodes)[0]!;
  const edge = Object.values(valid.edges)[0]!;

  it("accepts a well-formed graph", () => {
    expect(errorsFor(valid)).toEqual([]);
  });

  it("rejects an edge to a missing node", () => {
    const graph = { ...valid, edges: { e: { ...edge, id: "e", target: "zzz" } } };
    expect(errorsFor(graph)).toContain('Edge "e" ends at a missing node');
  });

  it("rejects duplicate expression keys", () => {
    const graph = { nodes: { ...valid.nodes, c: { ...nodeA, id: "c" } }, edges: {} };
    expect(errorsFor(graph)).toContain('Two nodes share the key "a"');
  });

  it("rejects loops", () => {
    const back = { id: "back", source: "b", sourcePort: "out", target: "a" };
    const graph = { ...valid, edges: { ...valid.edges, back } };
    expect(errorsFor(graph)).toContain("The connections form a loop");
  });

  it.each(["constructor", "prototype", "__proto__"])("rejects the reserved key %s", (key) => {
    const graph = { nodes: { a: { ...nodeA, key } }, edges: {} };
    expect(errorsFor(graph)).not.toEqual([]);
  });
});
