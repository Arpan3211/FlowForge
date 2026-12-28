import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { graphOf } from "@/domain/workflow/test-fixtures";
import { FlowForgeDatabase } from "./dexie/database";
import { DexieWorkflowRepository } from "./dexie/dexie-repository";
import { MemoryWorkflowRepository } from "./memory/memory-repository";
import {
  RevisionConflictError,
  WorkflowNotFoundError,
  type RepositoryOptions,
  type WorkflowRepository,
} from "./repository";

/** A clock that moves one second per call, so ordering is predictable. */
function options(): RepositoryOptions {
  let tick = 0;
  return { now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)) };
}

const implementations: [string, () => WorkflowRepository][] = [
  ["memory", () => new MemoryWorkflowRepository(options())],
  [
    "dexie",
    () => new DexieWorkflowRepository(new FlowForgeDatabase(crypto.randomUUID()), options()),
  ],
];

// Any future implementation, including a real API, has to pass this suite.
describe.each(implementations)("%s workflow repository", (_, make) => {
  let repository: WorkflowRepository;
  beforeEach(() => {
    repository = make();
  });

  it("lists the most recently updated workflow first", async () => {
    const first = await repository.create({ name: "First" });
    await repository.create({ name: "Second" });
    await repository.rename(first.summary.id, "Renamed");

    const names = (await repository.list()).map((item) => item.name);
    expect(names).toEqual(["Renamed", "Second"]);
  });

  it("stores and returns the graph", async () => {
    const graph = graphOf(["a", "b"], [["a", "b"]]);
    const { summary } = await repository.create({ name: "Flow", graph });

    const stored = await repository.get(summary.id);
    expect(stored.draft).toEqual({ workflowId: summary.id, revision: 1, graph });
    expect(stored.summary.nodeCount).toBe(2);
  });

  it("bumps the revision on save and refuses a stale writer", async () => {
    const { summary } = await repository.create({ name: "Flow" });

    const saved = await repository.saveDraft(summary.id, 1, graphOf(["a"]));
    expect(saved.revision).toBe(2);
    await expect(repository.saveDraft(summary.id, 1, graphOf([]))).rejects.toThrow(
      RevisionConflictError,
    );
    expect((await repository.get(summary.id)).summary.nodeCount).toBe(1);
  });

  it("rejects a blank name", async () => {
    await expect(repository.create({ name: "   " })).rejects.toThrow();
    expect(await repository.list()).toEqual([]);
  });

  it("deletes, and reports missing workflows", async () => {
    const { summary } = await repository.create({ name: "Flow" });
    await repository.delete(summary.id);

    expect(await repository.list()).toEqual([]);
    await expect(repository.get(summary.id)).rejects.toThrow(WorkflowNotFoundError);
    await expect(repository.rename(summary.id, "x")).rejects.toThrow(WorkflowNotFoundError);
  });
});
