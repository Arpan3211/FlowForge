import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { FlowForgeDatabase } from "./dexie/database";
import { DexieWorkflowRepository } from "./dexie/dexie-repository";
import { MemoryWorkflowRepository } from "./memory/memory-repository";
import type { LocalWorkflowRepository } from "./repository";
import {
  describeRunHistory,
  describeWorkflowStore,
  run,
  tickingClock,
  type Harness,
} from "./store-contract";

const implementations: [string, () => Harness<LocalWorkflowRepository>][] = [
  [
    "memory",
    () => {
      const repository = new MemoryWorkflowRepository(tickingClock());
      return {
        repository,
        passTime: async () => {},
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
        passTime: async () => {},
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

describe.each(implementations)("%s", (name, make) => {
  describeRunHistory(name, make);
});

describe.each(implementations)("%s clearing", (_, make) => {
  let repository: LocalWorkflowRepository;
  beforeEach(() => {
    repository = make().repository;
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
