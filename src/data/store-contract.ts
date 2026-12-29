import { beforeEach, describe, expect, it } from "vitest";
import { MAX_HISTORY_SIZE, MAX_RUNS, type StoredStatus } from "@/domain/simulator/history";
import { graphOf } from "@/domain/workflow/test-fixtures";
import { nodeRegistry } from "@/nodes/registry";
import {
  AlreadyPublishedError,
  CorruptWorkflowError,
  InvalidGraphError,
  RevisionConflictError,
  RunNotFoundError,
  VersionNotFoundError,
  WorkflowNotFoundError,
  type RepositoryOptions,
  type WorkflowRepository,
  type WorkflowStore,
} from "./repository";

/** A clock that moves one second per call, so ordering is predictable. */
export function tickingClock(): RepositoryOptions {
  let tick = 0;
  return { now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)) };
}

export interface Harness<Store extends WorkflowStore = WorkflowStore> {
  repository: Store;
  /** Damages stored data behind the repository's back. */
  corruptDraft(id: string, draft: { revision: number; graph: unknown }): Promise<void>;
  corruptSummary(id: string, patch: Record<string, unknown>): Promise<void>;
  /** Long enough that a silent run counts as interrupted. */
  passTime(): Promise<void>;
}

export const run = (workflowId: string, id: string, startedAt: number, status = "running") => ({
  id,
  workflowId,
  source: { kind: "draft" as const },
  status: status as StoredStatus,
  startedAt,
  events: [
    { type: "runStarted" as const, seq: 0, at: startedAt, source: { kind: "draft" as const }, graph: graphOf(["a"]) },
  ],
});

/** A graph that passes the types but not the structural rules. */
function loopedGraph() {
  const graph = graphOf(["a", "b"], [["a", "b"]]);
  const [edge] = Object.values(graph.edges);
  Object.assign(graph.edges, {
    back: { ...edge, id: "back", source: "b", target: "a" },
  });
  return graph;
}

/** A graph the validation rules accept: one trigger, then delays. */
function publishable(...ids: string[]) {
  const graph = graphOf(ids);
  Object.values(graph.nodes).forEach((node, index) => {
    node.type = index === 0 ? "manual_trigger" : "delay";
    node.config = { ...nodeRegistry.get(node.type)!.defaults };
  });
  return graph;
}

// Every implementation, the HTTP one included, has to pass this suite.
export function describeWorkflowStore(name: string, make: () => Harness | Promise<Harness>) {
  describe(`${name} workflow store`, () => {
    let harness: Harness;
    let repository: WorkflowStore;
    beforeEach(async () => {
      harness = await make();
      repository = harness.repository;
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

    it("never stores a graph that get() could not read", async () => {
      await expect(repository.create({ name: "Bad", graph: loopedGraph() })).rejects.toThrow(
        InvalidGraphError,
      );
      const { summary } = await repository.create({ name: "Good" });
      await expect(repository.saveDraft(summary.id, 1, loopedGraph())).rejects.toThrow(
        "form a loop",
      );

      expect((await repository.list()).map((item) => item.name)).toEqual(["Good"]);
      expect((await repository.get(summary.id)).draft.revision).toBe(1);
    });

    it("refuses to store the same connection twice", async () => {
      const graph = graphOf(["a", "b"], [["a", "b"]]);
      const [edge] = Object.values(graph.edges);
      Object.assign(graph.edges, { again: { ...edge, id: "again" } });
      const { summary } = await repository.create({ name: "Flow" });

      await expect(repository.saveDraft(summary.id, 1, graph)).rejects.toThrow("duplicates");
    });

    it("accepts an incomplete node config", async () => {
      const graph = graphOf(["a"]);
      Object.values(graph.nodes)[0]!.config = { url: "" };
      const { summary } = await repository.create({ name: "Draft", graph });

      expect((await repository.get(summary.id)).draft.graph).toEqual(graph);
    });

    it("reports damaged data, returns it raw and can delete it", async () => {
      const { summary } = await repository.create({ name: "Flow" });
      await harness.corruptDraft(summary.id, { revision: 1, graph: loopedGraph() });

      await expect(repository.get(summary.id)).rejects.toThrow(CorruptWorkflowError);
      expect(JSON.stringify(await repository.getRaw(summary.id))).toContain('"back"');
      await repository.delete(summary.id);
      expect(await repository.list()).toEqual([]);
    });

    it("publishes numbered versions that later edits do not change", async () => {
      const graph = publishable("a");
      Object.values(graph.nodes)[0]!.sampleOutput = { token: "secret" };
      const { summary } = await repository.create({ name: "Flow", graph });

      const first = await repository.publish(summary.id, 1);
      expect(first.version).toBe(1);
      expect(JSON.stringify(first)).not.toContain("secret");

      await repository.saveDraft(summary.id, 1, publishable("a", "b"));
      const second = await repository.publish(summary.id, 2);

      expect(second.version).toBe(2);
      expect(await repository.getVersion(summary.id, 1)).toEqual(first);
      expect((await repository.listVersions(summary.id)).map((v) => v.version)).toEqual([2, 1]);
    });

    it("refuses to publish a draft someone else has changed", async () => {
      const { summary } = await repository.create({ name: "Flow" });
      await repository.saveDraft(summary.id, 1, graphOf(["a"]));

      await expect(repository.publish(summary.id, 1)).rejects.toThrow(RevisionConflictError);
      expect(await repository.listVersions(summary.id)).toEqual([]);
    });

    it("lets one of two saves of the same revision through", async () => {
      const { summary } = await repository.create({ name: "Flow" });

      const results = await Promise.allSettled([
        repository.saveDraft(summary.id, 1, graphOf(["a"])),
        repository.saveDraft(summary.id, 1, graphOf(["b"])),
      ]);

      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(
        RevisionConflictError,
      );
      expect((await repository.get(summary.id)).draft.revision).toBe(2);
    });

    it("lets one of two publishes of the same revision through", async () => {
      const { summary } = await repository.create({ name: "Flow", graph: publishable("a") });

      const results = await Promise.allSettled([
        repository.publish(summary.id, 1),
        repository.publish(summary.id, 1),
      ]);

      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(
        AlreadyPublishedError,
      );
      expect(await repository.listVersions(summary.id)).toHaveLength(1);
    });

    it("deletes versions with their workflow", async () => {
      const { summary } = await repository.create({ name: "Flow", graph: publishable("a") });
      await repository.publish(summary.id, 1);
      await repository.delete(summary.id);

      expect(await repository.listVersions(summary.id)).toEqual([]);
      await expect(repository.getVersion(summary.id, 1)).rejects.toThrow(VersionNotFoundError);
    });

    it("still lists everything when one summary is damaged", async () => {
      await repository.create({ name: "Fine" });
      const { summary } = await repository.create({ name: "Broken" });
      await harness.corruptSummary(summary.id, { name: 7 });

      const items = await repository.list();
      expect(items.map((item) => [item.name, Boolean(item.damaged)])).toEqual([
        ["Fine", false],
        ["Unreadable workflow", true],
      ]);
      await expect(repository.get(summary.id)).rejects.toThrow(CorruptWorkflowError);
    });
  });
}

/** Run history, for a store that keeps it beside its workflows. */
export function describeRunHistory(
  name: string,
  make: () => Harness<WorkflowRepository> | Promise<Harness<WorkflowRepository>>,
) {
  describe(`${name} run history`, () => {
    let harness: Harness<WorkflowRepository>;
    let repository: WorkflowRepository;
    beforeEach(async () => {
      harness = await make();
      repository = harness.repository;
    });

    it("stores runs newest first, updates and deletes them", async () => {
      const { summary } = await repository.create({ name: "Flow" });
      const id = summary.id;
      await repository.saveRun(run(id, "a", 1));
      await repository.saveRun(run(id, "b", 2));
      await harness.passTime();
      // Still alive, so not to be called interrupted.
      await repository.heartbeat?.(id, "b");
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
  });
}
