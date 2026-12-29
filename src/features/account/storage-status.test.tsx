// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { RepositoryProvider } from "@/data/repository-provider";
import { AccountContext } from "./account-provider";
import type { Binding } from "./binding";
import { StorageStatus } from "./storage-status";

afterEach(cleanup);

async function setup(binding: Binding) {
  const repository = new MemoryWorkflowRepository();
  await repository.create({ name: "Mine" });
  const onChanged = vi.fn();
  render(
    <AccountContext value={{ binding, signOut: async () => true }}>
      <RepositoryProvider repository={repository}>
        <StorageStatus onChanged={onChanged} />
      </RepositoryProvider>
    </AccountContext>,
  );
  return { repository, onChanged, user: userEvent.setup() };
}

describe("StorageStatus", () => {
  it("clears a guest's data only after confirmation", async () => {
    const { repository, onChanged, user } = await setup({ kind: "guest", unchecked: false });
    expect(screen.getByText("Guest mode.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await repository.list()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    await user.click(screen.getByRole("button", { name: "Delete everything" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(await repository.list()).toEqual([]);
  });

  it("does not call anyone a guest when the session cannot be checked", async () => {
    await setup({ kind: "guest", unchecked: true });

    expect(screen.getByText(/Could not check/)).toBeInTheDocument();
    expect(screen.queryByText("Guest mode.")).not.toBeInTheDocument();
  });

  it("says that a signed-in user's work is saved to the account", async () => {
    await setup({ kind: "user", id: "a", email: "ada@example.com", expired: false });

    expect(screen.getByText(/ada@example.com/)).toHaveTextContent("saved to your account");
    expect(screen.queryByRole("button", { name: "Clear local data" })).not.toBeInTheDocument();
  });
});
