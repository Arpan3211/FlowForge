import { describe, expect, it } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { markInterrupted } from "./mark-interrupted";

async function setup() {
  const repository = new MemoryWorkflowRepository();
  const { summary } = await repository.create({ name: "Runs" });
  const save = (id: string, status: "running" | "succeeded") =>
    repository.saveRun({
      id,
      workflowId: summary.id,
      source: { kind: "draft" },
      status,
      startedAt: 1,
      events: [],
    });
  const statuses = async () =>
    Object.fromEntries((await repository.listRuns(summary.id)).map((r) => [r.id, r.status]));
  return { repository, id: summary.id, save, statuses };
}

describe("markInterrupted", () => {
  it("leaves the decision to a store that follows heartbeats", async () => {
    const { repository, id, save, statuses } = await setup();
    await save("elsewhere", "running");
    Object.assign(repository, { decidesInterrupted: true });

    await markInterrupted(repository, id, { isLocked: async () => false });

    expect(await statuses()).toEqual({ elsewhere: "running" });
  });

  it("marks only running records that no tab holds", async () => {
    const { repository, id, save, statuses } = await setup();
    await save("abandoned", "running");
    await save("alive", "running");
    await save("mine", "running");
    await save("done", "succeeded");

    await markInterrupted(repository, id, {
      except: "mine",
      isLocked: async (run) => run === "alive",
    });

    expect(await statuses()).toEqual({
      abandoned: "interrupted",
      alive: "running",
      mine: "running",
      done: "succeeded",
    });
  });

  it("leaves a run that finished while its lock was being checked", async () => {
    const { repository, id, save, statuses } = await setup();
    await save("late", "running");

    await markInterrupted(repository, id, {
      // Its tab saves the result, then lets go of the lock.
      isLocked: async () => {
        await save("late", "succeeded");
        return false;
      },
    });

    expect(await statuses()).toEqual({ late: "succeeded" });
  });
});
