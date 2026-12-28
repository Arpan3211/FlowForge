import { describe, expect, it } from "vitest";
import { applyCommand, type Command } from "./commands";
import { singleChangePath } from "./equal";
import { createHistory, execute, HISTORY_LIMIT, redo, undo } from "./history";
import { freePosition, layoutGraph } from "./layout";
import { graphOf } from "./test-fixtures";
import type { NodeId } from "./types";

const graph = graphOf(["a", "b", "c"], [["a", "b"], ["b", "c"]]);
const id = (value: string) => value as NodeId;
const move = (x: number): Command => ({ type: "moveNodes", positions: { [id("a")]: { x, y: 0 } } });

describe("commands", () => {
  it.each<Command>([
    move(5),
    { type: "removeElements", nodeIds: [id("b")], edgeIds: [] },
  ])("$type is undone by its inverse", (command) => {
    const applied = applyCommand(graph, command);
    expect(applied.graph).not.toEqual(graph);
    expect(applyCommand(applied.graph, applied.inverse).graph).toEqual(graph);
  });

  it("removes the connections of a removed node", () => {
    const { graph: next } = applyCommand(graph, {
      type: "removeElements",
      nodeIds: [id("b")],
      edgeIds: [],
    });
    expect(next.edges).toEqual({});
  });
});

describe("history", () => {
  it("undoes, redoes and drops redo after a new edit", () => {
    let history = execute(createHistory(graph), move(5));
    history = undo(history);
    expect(history.graph).toEqual(graph);
    expect(redo(history).graph.nodes[id("a")]?.position.x).toBe(5);
    expect(execute(history, move(9)).future).toEqual([]);
  });

  it("records nothing for a command without effect", () => {
    const history = createHistory(graph);
    expect(execute(history, move(0))).toBe(history);
  });

  it("merges commands that share a key", () => {
    let history = execute(createHistory(graph), move(1), "k");
    history = execute(history, move(2), "k");
    expect(history.past).toHaveLength(1);
    expect(undo(history).graph).toEqual(graph);
  });

  it("is capped", () => {
    let history = createHistory(graph);
    for (let x = 1; x <= HISTORY_LIMIT + 5; x++) history = execute(history, move(x));
    expect(history.past).toHaveLength(HISTORY_LIMIT);
  });
});

describe("layoutGraph", () => {
  it("places each step to the right of the one before", () => {
    const positions = layoutGraph(graph);
    expect(positions[id("b")]!.x).toBeGreaterThan(positions[id("a")]!.x);
    expect(positions[id("c")]!.x).toBeGreaterThan(positions[id("b")]!.x);
  });

  it("copes with a chain of 500 nodes", () => {
    const ids = Array.from({ length: 500 }, (_, i) => `n${i}`);
    const links = ids.slice(1).map((to, i): [string, string] => [ids[i]!, to]);
    expect(Object.keys(layoutGraph(graphOf(ids, links)))).toHaveLength(500);
  });
});

describe("freePosition", () => {
  it("moves down until nothing is underneath", () => {
    // The fixture stacks its nodes at the origin.
    expect(freePosition(graph, { x: 50, y: 10 })).toEqual({ x: 50, y: 98 });
    expect(freePosition(graph, { x: 500, y: 0 })).toEqual({ x: 500, y: 0 });
  });
});

describe("updateNode", () => {
  const rename: Command = { type: "updateNode", id: id("a"), patch: { name: "New" } };

  it("is undone by its inverse and keeps other parts identical", () => {
    const applied = applyCommand(graph, rename);
    expect(applied.graph.nodes[id("a")]?.config).toBe(graph.nodes[id("a")]?.config);
    expect(applyCommand(applied.graph, applied.inverse).graph).toEqual(graph);
  });

  it("changes nothing when the values are equal", () => {
    const same: Command = { type: "updateNode", id: id("a"), patch: { name: "A", config: {} } };
    expect(applyCommand(graph, same).graph).toBe(graph);
  });
});

describe("singleChangePath", () => {
  it("names one changed value, and nothing for several or for added rows", () => {
    const rows = { rows: [{ a: "1", b: "2" }] };
    expect(singleChangePath(rows, { rows: [{ a: "1", b: "3" }] })).toBe("rows.0.b");
    expect(singleChangePath(rows, { rows: [{ a: "0", b: "3" }] })).toBeNull();
    expect(singleChangePath(rows, { rows: [] })).toBeNull();
    expect(singleChangePath(rows, structuredClone(rows))).toBeNull();
  });
});
