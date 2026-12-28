import { EdgeChangeset, NodeChangeset } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import { graphOf } from "@/domain/workflow/test-fixtures";
import type { NodeId } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { createNodeAdapter } from "./flow-adapter";
import { createEditorStore } from "./store";

function setup(ids = ["a", "b"], links: [string, string][] = []) {
  let count = 0;
  const store = createEditorStore({
    graph: graphOf(ids, links),
    catalog: nodeRegistry,
    createId: () => `new-${++count}`,
  });
  return { store, state: () => store.getState() };
}
const id = (value: string) => value as NodeId;
const drag = (state: ReturnType<ReturnType<typeof setup>["state"]>, x: number, dragging: boolean) =>
  state.onNodesChange(
    new NodeChangeset([{ id: "a", type: "position", position: { x, y: 0 }, dragging }]),
  );

describe("editor store", () => {
  it("turns a whole drag into one undo step", () => {
    const { state } = setup();
    drag(state(), 10, true);
    drag(state(), 50, true);
    expect(state().past).toHaveLength(0);
    drag(state(), 80, false);

    expect(state().past).toHaveLength(1);
    expect(state().dragPositions.size).toBe(0);
    state().undo();
    expect(state().graph.nodes[id("a")]?.position.x).toBe(0);
  });

  it("merges arrow-key nudges until the selection changes", () => {
    const { state } = setup();
    drag(state(), 5, false);
    drag(state(), 10, false);
    expect(state().past).toHaveLength(1);

    state().selectAll();
    drag(state(), 15, false);
    expect(state().past).toHaveLength(2);
  });

  it("copies, pastes and removes a connected selection", () => {
    const { state } = setup(["a", "b"], [["a", "b"]]);
    state().selectAll();
    const { text } = state().copy()!;

    expect(state().paste(text)).toBe(true);
    expect(Object.values(state().graph.nodes).map((node) => node.key)).toEqual([
      "a",
      "b",
      "delay_1",
      "delay_2",
    ]);
    expect(Object.keys(state().graph.edges)).toHaveLength(2);
    expect(state().selectedNodes.size).toBe(2);

    state().removeSelection();
    expect(Object.keys(state().graph.nodes)).toEqual(["a", "b"]);
  });

  it("ignores clipboard text that is not FlowForge nodes", () => {
    const { state } = setup();
    expect(state().paste("hello")).toBe(false);
    expect(state().past).toHaveLength(0);
  });

  it("explains refused connections", () => {
    const { state } = setup();
    const connection = { source: id("a"), sourcePort: "out", target: id("b") };
    expect(state().connect(connection)).toBeNull();
    expect(state().connect(connection)).toBe("These are already connected.");
    expect(state().past).toHaveLength(1);
  });

  it("keeps unchanged React Flow nodes identical", () => {
    const { state } = setup();
    const adapt = createNodeAdapter();
    const view = () => adapt(state().graph.nodes, { ...state(), selected: state().selectedNodes });
    const before = view();
    state().onNodesChange(new NodeChangeset([{ id: "b", type: "select", selected: true }]));
    const after = view();

    expect(after[0]).toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
  });

  it("does not notify when a change has no effect", () => {
    const { store, state } = setup();
    let calls = 0;
    store.subscribe(() => calls++);
    state().onEdgesChange(new EdgeChangeset([{ id: "x", type: "select", selected: false }]));
    expect(calls).toBe(0);
  });

  it("keeps secret headers when pasting, though the clipboard never gets them", () => {
    const { state } = setup(["a"]);
    Object.assign(state().graph.nodes[id("a")]!, {
      type: "http_request",
      config: { headers: [{ name: "Authorization", value: "Bearer s3cret" }] },
    });
    state().selectAll();
    const { text } = state().copy()!;

    expect(text).not.toContain("s3cret");
    state().paste(text);
    expect(JSON.stringify(Object.values(state().graph.nodes)[1]?.config)).toContain("s3cret");
  });

  it("duplicates without replacing what was copied", () => {
    const { state } = setup(["a", "b"]);
    state().onNodesChange(new NodeChangeset([{ id: "a", type: "select", selected: true }]));
    const { text } = state().copy()!;
    state().selectAll();
    state().duplicate();
    state().paste(text);
    expect(Object.keys(state().graph.nodes)).toHaveLength(5);
  });
});
