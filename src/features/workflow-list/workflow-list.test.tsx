// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { RepositoryProvider } from "@/data/repository-provider";
import { WorkflowList } from "./workflow-list";

// Only the demo button navigates.
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(cleanup);

async function setup(names: string[] = [], repository = new MemoryWorkflowRepository()) {
  for (const name of names) await repository.create({ name });
  render(
    <RepositoryProvider repository={repository}>
      <WorkflowList />
    </RepositoryProvider>,
  );
  return { repository, user: userEvent.setup() };
}

describe("WorkflowList", () => {
  it("creates a workflow from the empty state", async () => {
    const { user } = await setup();
    await screen.findByText("No workflows yet");

    await user.click(screen.getByRole("button", { name: "New workflow" }));
    await user.type(screen.getByLabelText("Name"), "Onboarding");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("link", { name: "Onboarding" })).toBeInTheDocument();
  });

  it("shows a validation error and creates nothing", async () => {
    const { user, repository } = await setup();
    await user.click(screen.getByRole("button", { name: "New workflow" }));
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a name");
    expect(await repository.list()).toEqual([]);
  });

  it("searches by name", async () => {
    const { user } = await setup(["Orders", "Onboarding"]);
    await user.type(await screen.findByLabelText("Search workflows"), "board");

    expect(screen.getByRole("link", { name: "Onboarding" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Orders" })).not.toBeInTheDocument();
  });

  it("duplicates and deletes from the row menu", async () => {
    const { user } = await setup(["Orders"]);

    await user.click(await screen.findByRole("button", { name: "Actions for Orders" }));
    await user.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    await screen.findByRole("link", { name: "Orders (copy)" });

    await user.click(screen.getByRole("button", { name: "Actions for Orders" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Orders" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "New workflow" })).toHaveFocus();
  });

  it("offers a retry when storage fails", async () => {
    const repository = new MemoryWorkflowRepository();
    vi.spyOn(repository, "list").mockRejectedValueOnce(new Error("blocked"));
    const { user } = await setup([], repository);

    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No workflows yet")).toBeInTheDocument();
  });

  it("imports pasted JSON, and says why it refuses bad JSON", async () => {
    const { user, repository } = await setup();
    await user.click(screen.getByRole("button", { name: "Paste JSON" }));
    const box = screen.getByLabelText("Workflow JSON");

    await user.click(box);
    await user.paste("not json");
    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not valid JSON");
    expect(await repository.list()).toEqual([]);

    await user.clear(box);
    await user.paste(readFileSync("examples/customer-onboarding.json", "utf8"));
    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByRole("link", { name: "Customer onboarding" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
