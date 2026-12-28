import { describe, expect, it } from "vitest";
import { findCycle } from "./graph";

const graph = (ids: string[], links: [string, string][]) => ({
  nodes: Object.fromEntries(ids.map((id) => [id, {}])),
  edges: Object.fromEntries(links.map(([source, target], i) => [i, { source, target }])),
});

describe("findCycle", () => {
  it("accepts branches that join again", () => {
    const diamond = graph(
      ["a", "b", "c", "d"],
      [["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]],
    );
    expect(findCycle(diamond)).toBeNull();
  });

  it("returns only the nodes on the loop", () => {
    const looped = graph(["a", "b", "c"], [["a", "b"], ["b", "c"], ["c", "b"]]);
    expect(findCycle(looped)).toEqual(["b", "c"]);
  });

  it("finds a node connected to itself", () => {
    expect(findCycle(graph(["a"], [["a", "a"]]))).toEqual(["a"]);
  });

  it("handles a very long chain without overflowing", () => {
    const ids = Array.from({ length: 20_000 }, (_, i) => `n${i}`);
    const links = ids.slice(1).map((id, i): [string, string] => [ids[i]!, id]);
    expect(findCycle(graph(ids, links))).toBeNull();
  });
});
