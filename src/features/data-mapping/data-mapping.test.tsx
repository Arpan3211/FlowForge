// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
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

/** Webhook → Email, with the email node selected. */
function setup({ connected = true } = {}) {
  const store = createEditorStore({ graph: emptyGraph(), catalog: nodeRegistry });
  const state = () => store.getState();
  state().addNode(nodeRegistry.get("webhook")!, "Signup", { x: 0, y: 0 });
  const [source] = Object.keys(state().graph.nodes) as [NodeId];
  state().updateNode(source, { sampleOutput: { body: { email: "ada@example.com" } } });
  state().addNode(nodeRegistry.get("email")!, "Welcome", { x: 300, y: 0 });
  const target = (Object.keys(state().graph.nodes) as NodeId[]).find((id) => id !== source)!;
  if (connected) state().connect({ source, sourcePort: "out", target });
  render(
    <EditorStoreContext value={store}>
      <ConfigPanel />
    </EditorStoreContext>,
  );
  const node = (id = target) => state().graph.nodes[id]!;
  return { store, node, source, user: userEvent.setup() };
}

const insertEmail = () =>
  screen.getByRole("button", { name: /insert nodes\.webhook_1\.body\.email$/ });

describe("data mapping", () => {
  it("inserts a field from the keyboard and previews it from sample data", async () => {
    const { node, user } = setup();
    act(() => screen.getByRole("textbox", { name: "To" }).focus());
    insertEmail().focus();
    await user.keyboard("{Enter}");

    expect(node().config.to).toBe("{{ nodes.webhook_1.body.email }}");
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByText("Preview (sample data):", { exact: false })).toBeInTheDocument();
  });

  it("warns about a node that was deleted or does not run first", async () => {
    const { store, source } = setup({ connected: false });
    const ids = Object.keys(store.getState().graph.nodes) as NodeId[];
    const target = ids.find((id) => id !== source)!;
    act(() => {
      const config = store.getState().graph.nodes[target]!.config;
      store.getState().updateNode(target, {
        config: { ...config, to: "{{ nodes.webhook_1.body }}", subject: "{{ nodes.gone.x }}" },
      });
    });

    expect(await screen.findByText('"Signup" does not run before this node.')).toBeVisible();
    expect(screen.getByText('No node has the key "gone".', { exact: false })).toBeVisible();
  });

  it("edits sample output as one undo step and resets it", async () => {
    const { store, node, source, user } = setup();
    const [, target] = Object.keys(store.getState().graph.nodes) as [NodeId, NodeId];
    act(() =>
      store.getState().onNodesChange([
        { id: target, type: "select", selected: false },
        { id: source, type: "select", selected: true },
      ]),
    );
    expect(node(source).sampleOutput).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Reset to default" }));
    expect(node(source)).not.toHaveProperty("sampleOutput");
    act(() => store.getState().undo());
    expect(node(source).sampleOutput).toEqual({ body: { email: "ada@example.com" } });
  });

  it("collapses the panel and remembers it", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Hide node settings" }));
    expect(screen.queryByLabelText("Node name")).not.toBeInTheDocument();
    cleanup();
    setup();
    expect(screen.getByRole("button", { name: "Show node settings" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});
