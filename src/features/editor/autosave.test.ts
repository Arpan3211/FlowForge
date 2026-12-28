import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RevisionConflictError } from "@/data/repository";
import { graphOf } from "@/domain/workflow/test-fixtures";
import type { Draft, WorkflowGraph } from "@/domain/workflow/types";
import { createAutosaver, type SaveStatus } from "./autosave";

const saved = (revision: number, graph: WorkflowGraph): Draft => ({
  workflowId: "w",
  revision,
  graph,
});

function setup(save = vi.fn(async (r: number, g: WorkflowGraph) => saved(r + 1, g))) {
  const statuses: SaveStatus[] = [];
  const autosaver = createAutosaver({
    revision: 1,
    save,
    onStatus: (status) => statuses.push(status),
    delayMs: 500,
  });
  return { autosaver, save, statuses };
}

describe("autosave", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("writes only the latest graph once edits pause", async () => {
    const { autosaver, save, statuses } = setup();
    autosaver.schedule(graphOf(["a"]));
    await vi.advanceTimersByTimeAsync(400);
    const latest = graphOf(["a", "b"]);
    autosaver.schedule(latest);
    await vi.advanceTimersByTimeAsync(500);

    expect(save).toHaveBeenCalledExactlyOnceWith(1, latest);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("saves during continuous editing, not only after a pause", async () => {
    const { autosaver, save } = setup();
    for (let elapsed = 0; elapsed < 7000; elapsed += 200) {
      autosaver.schedule(graphOf(["a"]));
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(save.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("never overlaps writes, and uses the new revision for the next one", async () => {
    let finish = () => {};
    const save = vi.fn(
      (revision: number, graph: WorkflowGraph) =>
        new Promise<Draft>((resolve) => {
          finish = () => resolve(saved(revision + 1, graph));
        }),
    );
    const { autosaver } = setup(save);

    autosaver.schedule(graphOf(["a"]));
    await vi.advanceTimersByTimeAsync(500);
    autosaver.schedule(graphOf(["b"]));
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenLastCalledWith(2, expect.anything());
  });

  it("keeps the edit after a failure so flush can retry it", async () => {
    const save = vi.fn(async (r: number, g: WorkflowGraph) => saved(r + 1, g));
    save.mockRejectedValueOnce(new Error("quota"));
    const { autosaver, statuses } = setup(save);

    autosaver.schedule(graphOf(["a"]));
    await autosaver.flush();
    expect(statuses.at(-1)).toBe("error");
    await autosaver.flush();
    expect(statuses.at(-1)).toBe("saved");
  });

  it("stops for good after a conflict", async () => {
    const save = vi.fn(async (r: number, g: WorkflowGraph) => saved(r + 1, g));
    save.mockRejectedValueOnce(new RevisionConflictError("w"));
    const { autosaver, statuses } = setup(save);

    autosaver.schedule(graphOf(["a"]));
    await autosaver.flush();
    autosaver.schedule(graphOf(["b"]));
    await autosaver.flush();

    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("conflict");
  });
});

describe("settle", () => {
  it("writes pending edits and returns the revision", async () => {
    const { autosaver, save } = setup();
    autosaver.schedule(graphOf(["a"]));

    expect(await autosaver.settle()).toBe(2);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("returns null after a conflict", async () => {
    const { autosaver, statuses } = setup(
      vi.fn(async () => {
        throw new RevisionConflictError("w");
      }),
    );
    autosaver.schedule(graphOf(["a"]));

    expect(await autosaver.settle()).toBeNull();
    expect(statuses.at(-1)).toBe("conflict");
  });
});
