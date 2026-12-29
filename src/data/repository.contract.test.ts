import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_HISTORY_SIZE, MAX_RUNS, type StoredStatus } from "@/domain/simulator/history";
import { graphOf } from "@/domain/workflow/test-fixtures";
import { FlowForgeDatabase } from "./dexie/database";
import { DexieWorkflowRepository } from "./dexie/dexie-repository";
import { MemoryWorkflowRepository } from "./memory/memory-repository";
import { RunNotFoundError, type LocalWorkflowRepository } from "./repository";
import { describeWorkflowStore, tickingClock, type Harness } from "./store-contract";

const run = (workflowId: string, id: string, startedAt: number, status = "running") => ({
  id,
  workflowId,
  source: { kind: "draft" as const },
  status: status as StoredStatus,
  startedAt,
  events: [
    { type: "runStarted" as const, seq: 0, at: startedAt, source: { kind: "draft" as const }, graph: graphOf(["a"]) },
  ],
});

const implementations: [string, () => Harness<LocalWorkflowRepository>][] = [
  [
    "memory",
    () => {
      const repository = new MemoryWorkflowRepository(tickingClock());
      return {
        repository,
        corruptDraft: async (id, draft) => repository.overwriteRaw(id, { draft }),
        corruptSummary: async (id, patch) =>
          repository.overwriteRaw(id, { summary: { id, ...patch } }),
      };
    },
  ],
  [
    "dexie",
    () => {
      const db = new FlowForgeDatabase(crypto.randomUUID());
      return {
        repository: new DexieWorkflowRepository(db, tickingClock()),
        corruptDraft: async (id, draft) => {
          await db.table("drafts").put({ ...draft, workflowId: id });
        },
        corruptSummary: async (id, patch) => {
          await db.table("workflows").put({ id, ...patch });
        },
      };
    },
  ],
];

describe.each(implementations)("%s", (name, make) => {
  describeWorkflowStore(name, make);
});

// Run history moves to the server in step 3.
describe.each(implementations)("%s run history", (_, make) => {
  let repository: LocalWorkflowRepository;
  beforeEach(() => {
    repository = make().repository;
  });

  it("stores runs newest first, updates and deletes them", async () => {
    const { summary } = await repository.create({ name: "Flow" });
    const id = summary.id;
    await repository.saveRun(run(id, "a", 1));
    await repository.saveRun(run(id, "b", 2));
    await repository.setRunStatus(id, "a", "interrupted");

    expect((await repository.listRuns(id)).map((r) => [r.id, r.status])).toEqual([
      ["b", "running"],
      ["a", "interrupted"],
    ]);
    expect((await repository.getRun(id, "a")).events).toEqual(run(id, "a", 1).events);

    await repository.deleteRun(id, "a");
    await expect(repository.getRun(id, "a")).rejects.toThrow(RunNotFoundError);
    await repository.deleteRuns(id);
    expect(await repository.listRuns(id)).toEqual([]);
  });

  it("keeps only the newest runs, and deletes them with the workflow", async () => {
    const { summary } = await repository.create({ name: "Flow" });
    const id = summary.id;
    for (let i = 1; i <= MAX_RUNS + 2; i++) {
      await repository.saveRun(run(id, `r${i}`, i, "succeeded"));
    }
    const kept = await repository.listRuns(id);
    expect(kept).toHaveLength(MAX_RUNS);
    expect(kept.at(-1)?.id).toBe("r3");

    await repository.delete(id);
    expect(await repository.listRuns(id)).toEqual([]);
  });

  it("refuses a run too large to keep", async () => {
    const huge = run("w", "big", 1);
    Object.assign(huge.events[0]!, { note: "x".repeat(MAX_HISTORY_SIZE) });
    expect(await repository.saveRun(huge)).toBe(false);
    expect(await repository.listRuns("w")).toEqual([]);
  });

  it("empties everything, runs included", async () => {
    const { summary } = await repository.create({ name: "Flow" });
    await repository.publish(summary.id, 1);
    await repository.saveRun(run(summary.id, "a", 1));

    await repository.clear();

    expect(await repository.list()).toEqual([]);
    expect(await repository.listVersions(summary.id)).toEqual([]);
    expect(await repository.listRuns(summary.id)).toEqual([]);
  });
});
