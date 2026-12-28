import { describe, expect, it } from "vitest";
import { checkConnection, connectableTargets, findTypeProblem } from "./connections";
import { graphOf, testCatalog } from "./test-fixtures";
import type { NodeId } from "./types";

const graph = graphOf(["a", "b", "c"], [["a", "b"], ["b", "c"]]);
const check = (source: string, target: string, sourcePort = "out") => {
  const result = checkConnection(graph, testCatalog, {
    source: source as NodeId,
    target: target as NodeId,
    sourcePort,
  });
  return result.ok ? "ok" : result.reason;
};

describe("checkConnection", () => {
  it("allows a new forward link", () => {
    expect(check("a", "c")).toBe("ok");
  });

  it("blocks loops, self links, duplicates and unknown ports", () => {
    expect(check("c", "a")).toMatch(/loop/);
    expect(check("a", "a")).toMatch(/itself/);
    expect(check("a", "b")).toMatch(/already/);
    expect(check("a", "c", "true")).toMatch(/no such output/);
    expect(check("a", "zzz")).toMatch(/exist/);
  });

  it("blocks input on triggers", () => {
    const withTrigger = structuredClone(graph);
    Object.values(withTrigger.nodes)[2]!.type = "manual_trigger";
    expect(findTypeProblem(withTrigger, testCatalog)).toMatch(/cannot have an input/);
  });
});

describe("connectableTargets", () => {
  it("offers only what would pass checkConnection", () => {
    const graph = graphOf(["a", "b", "c", "d"], [
      ["a", "b"],
      ["b", "c"],
    ]);
    for (const source of Object.keys(graph.nodes) as NodeId[]) {
      const port = testCatalog.get(graph.nodes[source]!.type)!.outputs[0]!;
      const allowed = (Object.keys(graph.nodes) as NodeId[]).filter(
        (target) =>
          checkConnection(graph, testCatalog, { source, sourcePort: port, target }).ok,
      );
      expect(connectableTargets(graph, testCatalog, source, port)).toEqual(allowed);
    }
  });
});
