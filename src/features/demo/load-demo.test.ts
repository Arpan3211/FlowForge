import { describe, expect, it } from "vitest";
import { MemoryWorkflowRepository } from "@/data/memory/memory-repository";
import { planRetry } from "@/domain/simulator/retry";
import { createRunLog } from "@/domain/simulator/run-log";
import type { NodeId } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { loadDemo } from "./load-demo";

describe("loadDemo", () => {
  it("adds the workflow with a run for each branch and a failure", async () => {
    const repository = new MemoryWorkflowRepository();
    const { id, name } = await loadDemo(repository, 1_000_000);
    expect(name).toBe("Customer onboarding");

    const runs = await repository.listRuns(id);
    expect(runs.map((run) => run.status)).toEqual(["succeeded", "succeeded", "failed"]);
    const [welcome, alert, failed] = await Promise.all(
      runs.map(async (run) => createRunLog((await repository.getRun(id, run.id)).events)),
    );
    const node = (log: typeof welcome, nodeId: string) => log!.end().nodes.get(nodeId as NodeId)!;

    expect(node(welcome, "create").attempts.map((a) => a.status)).toEqual(["failed", "succeeded"]);
    expect(node(welcome, "welcome").status).toBe("succeeded");
    expect(node(alert, "alert").status).toBe("succeeded");
    expect(node(alert, "welcome").status).toBe("skipped");
    expect(node(failed, "create").attempts).toHaveLength(3);
    expect(planRetry(failed!.events, nodeRegistry).ok).toBe(true);
  });

  it("does not reuse the name of an existing copy", async () => {
    const repository = new MemoryWorkflowRepository();
    await loadDemo(repository);
    expect((await loadDemo(repository)).name).toBe("Customer onboarding (copy)");
  });
});
