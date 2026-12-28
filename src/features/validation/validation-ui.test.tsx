// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { emptyGraph, type NodeId } from "@/domain/workflow/types";
import { ConfigPanel } from "@/features/config-panel/config-panel";
import { createEditorStore } from "@/features/editor/store";
import { EditorStoreContext } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function setup(type: string) {
  const store = createEditorStore({ graph: emptyGraph(), catalog: nodeRegistry });
  store.getState().addNode(nodeRegistry.get(type)!, "Step", { x: 0, y: 0 });
  const [id] = Object.keys(store.getState().graph.nodes) as [NodeId];
  render(
    <EditorStoreContext value={store}>
      <ConfigPanel />
    </EditorStoreContext>,
  );
  return { store, id, user: userEvent.setup() };
}

describe("focusing an issue", () => {
  it.each([
    ["email", ["subject"], "Subject"],
    ["delay", ["durationMs"], "Wait (milliseconds)"],
    ["delay", undefined, "Node name"],
  ])("selects the %s node and focuses %s", async (type, path, label) => {
    const { store, id } = setup(type);
    act(() => store.getState().clearSelection());
    act(() => store.getState().focusField(id, path));

    await waitFor(() => expect(screen.getByLabelText(label)).toHaveFocus());
    expect(store.getState().focusRequest).toBeNull();
  });

  it("opens a collapsed panel", async () => {
    const { store, id, user } = setup("delay");
    await user.click(screen.getByRole("button", { name: "Hide node settings" }));
    act(() => store.getState().focusField(id, ["durationMs"]));

    await waitFor(() => expect(screen.getByLabelText("Wait (milliseconds)")).toHaveFocus());
  });
});

describe("unwritten values", () => {
  it("records a blank name until it is filled or the node is left", async () => {
    const { store, user } = setup("delay");
    const name = screen.getByLabelText("Node name");
    await user.clear(name);
    expect([...store.getState().unwritten.values()]).toEqual(["The name of “Step” is not saved"]);

    act(() => store.getState().clearSelection());
    expect(store.getState().unwritten.size).toBe(0);
  });
});
