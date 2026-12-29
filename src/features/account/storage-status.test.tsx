// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { RepositoryProvider } from "@/data/repository-provider";
import { StorageStatus } from "./storage-status";

const session = vi.hoisted(() => ({
  data: null as { user: { email: string } } | null,
  error: null as { status: number } | null,
}));
vi.mock("./auth-client", () => ({
  authClient: { useSession: () => ({ ...session, isPending: false }) },
}));

afterEach(() => {
  cleanup();
  session.data = null;
  session.error = null;
});

async function setup() {
  const repository = new MemoryWorkflowRepository();
  await repository.create({ name: "Mine" });
  const onCleared = vi.fn();
  render(
    <RepositoryProvider repository={repository}>
      <StorageStatus onCleared={onCleared} />
    </RepositoryProvider>,
  );
  return { repository, onCleared, user: userEvent.setup() };
}

describe("StorageStatus", () => {
  it("clears a guest's data only after confirmation", async () => {
    const { repository, onCleared, user } = await setup();
    expect(screen.getByText("Guest mode.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await repository.list()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Clear local data" }));
    await user.click(screen.getByRole("button", { name: "Delete everything" }));
    await waitFor(() => expect(onCleared).toHaveBeenCalled());
    expect(await repository.list()).toEqual([]);
  });

  it("does not call anyone a guest when the session cannot be checked", async () => {
    session.error = { status: 429 };
    await setup();

    expect(screen.getByText(/Could not check/)).toBeInTheDocument();
    expect(screen.queryByText("Guest mode.")).not.toBeInTheDocument();
  });

  it("treats a server without accounts as guest mode", async () => {
    session.error = { status: 503 };
    await setup();

    expect(screen.getByText("Guest mode.")).toBeInTheDocument();
  });

  it("tells a signed-in user that the work is still local", async () => {
    session.data = { user: { email: "ada@example.com" } };
    await setup();

    expect(screen.getByText(/ada@example.com/)).toHaveTextContent(
      "still saved in this browser only, not in your account",
    );
    expect(screen.queryByRole("button", { name: "Clear local data" })).not.toBeInTheDocument();
  });
});
