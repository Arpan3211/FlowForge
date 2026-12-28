// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { workflowGraphSchema } from "@/domain/workflow/schema";
import { emptyGraph } from "@/domain/workflow/types";
import { createEditorStore } from "@/features/editor/store";
import { EditorStoreContext } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { ConfigPanel } from "./config-panel";

afterEach(cleanup);

/** A store with one selected node of the given type, shown in the panel. */
function setup(type: string) {
  const store = createEditorStore({ graph: emptyGraph(), catalog: nodeRegistry });
  store.getState().addNode(nodeRegistry.get(type)!, "Step", { x: 0, y: 0 });
  render(
    <EditorStoreContext value={store}>
      <ConfigPanel />
    </EditorStoreContext>,
  );
  const node = () => Object.values(store.getState().graph.nodes)[0]!;
  return { store, node, user: userEvent.setup() };
}

const expectSaveable = (store: ReturnType<typeof setup>["store"]) =>
  expect(workflowGraphSchema.safeParse(store.getState().graph).success).toBe(true);

describe("ConfigPanel", () => {
  it("renames in one undo step and shows the undone value", async () => {
    const { store, node, user } = setup("delay");
    const name = screen.getByLabelText("Node name");
    await user.clear(name);
    await user.type(name, "Pause briefly");

    expect(node().name).toBe("Pause briefly");
    expect(node().key).toBe("delay_1");
    // Clearing is not written; typing the new name is one step.
    expect(store.getState().past).toHaveLength(2);
    act(() => store.getState().undo());
    expect(name).toHaveValue("Step");
    expect(store.getState().future).toHaveLength(1);
  });

  it("does not write a blank name", async () => {
    const { store, node, user } = setup("delay");
    await user.clear(screen.getByLabelText("Node name"));

    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    expect(node().name).toBe("Step");
    expectSaveable(store);
  });

  it("keeps an invalid value in the draft and explains it", async () => {
    const { store, node, user } = setup("delay");
    await user.clear(screen.getByLabelText("Wait (milliseconds)"));

    expect(await screen.findByText("Enter a whole number from 0 to 60000")).toBeInTheDocument();
    expect(node().config.durationMs).toBeNull();
    expectSaveable(store);
  });

  it("shows fields only when they apply, and clears their errors", async () => {
    const { user } = setup("condition");
    await user.type(screen.getByLabelText("Value"), "x");
    expect(await screen.findByText("Enter a value to compare with")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Operator"), "isEmpty");
    expect(screen.queryByLabelText("Compare with")).not.toBeInTheDocument();
    expect(screen.queryByText("Enter a value to compare with")).not.toBeInTheDocument();
  });

  it("masks secret header values until asked", async () => {
    const { store, node, user } = setup("http_request");
    await user.click(screen.getByRole("button", { name: "Add header" }));
    await user.type(screen.getByLabelText("Header 1 name"), "Authorization");
    await user.type(screen.getByLabelText("Header 1 value"), "Bearer abc");

    const value = screen.getByLabelText("Header 1 value");
    expect(value).toHaveAttribute("type", "password");
    expect(screen.getByText(/do not enter real secrets/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show header 1 value" }));
    expect(value).toHaveAttribute("type", "text");
    expect(node().config.headers).toEqual([{ name: "Authorization", value: "Bearer abc" }]);

    // Undo takes back the typed value as one step, without touching the name.
    act(() => store.getState().undo());
    expect(value).toHaveValue("");
    expect(screen.getByLabelText("Header 1 name")).toHaveValue("Authorization");
  });

  it("does not reveal the next secret when a revealed row is removed", async () => {
    const { user } = setup("http_request");
    for (const [row, name] of [["1", "Authorization"], ["2", "Cookie"]] as const) {
      await user.click(screen.getByRole("button", { name: "Add header" }));
      await user.type(screen.getByLabelText(`Header ${row} name`), name);
    }
    await user.click(screen.getByRole("button", { name: "Show header 1 value" }));
    await user.click(screen.getByRole("button", { name: "Remove header 1" }));

    expect(screen.getByLabelText("Header 1 name")).toHaveValue("Cookie");
    expect(screen.getByLabelText("Header 1 value")).toHaveAttribute("type", "password");
  });

  it("records nothing just by showing an older node", () => {
    const { store } = setup("http_request");
    expect(store.getState().past).toHaveLength(1);
  });
});
