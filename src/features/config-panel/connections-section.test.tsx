// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { graphOf } from "@/domain/workflow/test-fixtures";
import type { NodeId } from "@/domain/workflow/types";
import { createEditorStore } from "@/features/editor/store";
import { EditorStoreContext } from "@/features/editor/store-context";
import { nodeRegistry } from "@/nodes/registry";
import { ConnectionsSection } from "./connections-section";

afterEach(cleanup);

describe("ConnectionsSection", () => {
  it("connects and disconnects without a pointer", async () => {
    const store = createEditorStore({ graph: graphOf(["a", "b"]), catalog: nodeRegistry });
    const node = store.getState().graph.nodes["a" as NodeId]!;
    render(
      <EditorStoreContext value={store}>
        <ConnectionsSection node={node} />
      </EditorStoreContext>,
    );
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText("Connect Output to"), "b");
    await user.click(screen.getByRole("button", { name: "Connect Output" }));
    expect(Object.values(store.getState().graph.edges)).toHaveLength(1);
    expect(screen.getByText("To B")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove connection to b" }));
    expect(store.getState().graph.edges).toEqual({});
    expect(screen.getByRole("region", { name: "Connections" })).toHaveFocus();
  });
});
