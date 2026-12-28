// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { RepositoryProvider } from "@/data/repository-provider";
import { loadDemo } from "@/features/demo/load-demo";
import { Monitor } from "./monitor";

// React Flow needs real layout; the browser tests cover the canvas.
vi.mock("@/features/editor/read-only-canvas", () => ({ ReadOnlyCanvas: () => null }));

afterEach(cleanup);

async function setup() {
  const repository = new MemoryWorkflowRepository();
  const { id } = await loadDemo(repository);
  const onRetry = vi.fn();
  const onForget = vi.fn();
  // Which run is open is the editor's state.
  const props = { workflowId: id, current: null, running: false, saved: 0, onRetry, onForget };
  const view = render(
    <RepositoryProvider repository={repository}>
      <Monitor {...props} opened={null} onOpen={(run) => run && show(run)} />
    </RepositoryProvider>,
  );
  function show(run: Parameters<typeof Monitor>[0]["opened"]) {
    view.rerender(
      <RepositoryProvider repository={repository}>
        <Monitor {...props} opened={run} onOpen={(next) => next && show(next)} />
      </RepositoryProvider>,
    );
  }
  const user = userEvent.setup();
  const history = await screen.findByRole("navigation", { name: "Run history" });
  await within(history).findAllByRole("listitem");
  const open = async (note: RegExp) => {
    await user.click(within(history).getByRole("button", { name: note }));
    await screen.findByRole("complementary", { name: "Run details" });
  };
  return { repository, id, user, history, open, onRetry, onForget };
}

const details = () => screen.getByRole("complementary", { name: "Run details" });
const row = (name: RegExp) => within(details()).getByRole("button", { name });

describe("run view", () => {
  it("lists stored runs, newest first, with what each shows", async () => {
    const { history } = await setup();
    const items = within(history).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Welcome path"),
      expect.stringContaining("No email address"),
      expect.stringContaining("Account service down"),
    ]);
  });

  it("shows each attempt, input and output of a node", async () => {
    const { user, open } = await setup();
    await open(/Welcome path/);
    await user.click(row(/Create account/));

    expect(details()).toHaveTextContent("Attempt 1: failed");
    expect(details()).toHaveTextContent("Retried after 500 ms.");
    expect(details()).toHaveTextContent("Attempt 2: succeeded");
    expect(within(details()).getByLabelText("Output")).toHaveTextContent("cus_1042");
    expect(within(details()).getByRole("button", { name: "All nodes" })).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(row(/Create account/)).toHaveFocus();
  });

  it("moves through the node list with arrows", async () => {
    const { user, open } = await setup();
    await open(/Welcome path/);
    const rows = within(details()).getAllByRole("button");
    expect(rows.filter((item) => item.tabIndex === 0)).toEqual([rows[0]]);

    rows[0]!.focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(rows[2]).toHaveFocus();
    await user.keyboard("{End}");
    expect(rows.at(-1)).toHaveFocus();
  });

  it("replays to an earlier position", async () => {
    const { open } = await setup();
    await open(/Welcome path/);
    expect(row(/Send welcome email/)).toHaveTextContent("Succeeded");

    fireEvent.change(screen.getByRole("slider", { name: "Replay position" }), {
      target: { value: "0" },
    });
    expect(row(/Send welcome email/)).toHaveTextContent("Not started");
    expect(screen.getByRole("button", { name: "Latest" })).toBeEnabled();
  });

  it("retries a failed run on its snapshot", async () => {
    const { user, open, onRetry } = await setup();
    await open(/Account service down/);
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ source: { kind: "draft" }, retryOf: expect.any(String) }),
    );
  });

  it("asks before deleting a run", async () => {
    const { user, history, repository, id, onForget } = await setup();
    await user.click(within(history).getAllByRole("button", { name: /Delete run from/ })[0]!);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await repository.listRuns(id)).toHaveLength(3);

    await user.click(within(history).getByRole("button", { name: "Delete all runs" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(async () => expect(await repository.listRuns(id)).toEqual([]));
    expect(onForget).toHaveBeenCalledWith(undefined);
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
  });
});
