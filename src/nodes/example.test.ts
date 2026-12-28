import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runWorkflow } from "@/domain/simulator/engine";
import { createRunLog } from "@/domain/simulator/run-log";
import { parseWorkflowFile } from "@/domain/workflow/transfer";
import type { NodeId, WorkflowGraph } from "@/domain/workflow/types";
import { validateWorkflow } from "@/domain/workflow/validation";
import { nodeRegistry } from "./registry";

const file = readFileSync("examples/customer-onboarding.json", "utf8");

function load(text: string): WorkflowGraph {
  const result = parseWorkflowFile(text, nodeRegistry);
  if (!result.ok) throw new Error(result.error);
  return result.workflow.graph;
}

async function run(graph: WorkflowGraph) {
  const log = createRunLog();
  const clock = {
    now: () => 0,
    // Waits pass at once; the run's own time limit never fires.
    setTimeout(callback: () => void, ms: number) {
      if (ms <= 10_000) queueMicrotask(callback);
      return () => {};
    },
  };
  await runWorkflow({
    graph,
    catalog: nodeRegistry,
    source: { kind: "draft" },
    clock,
    signal: new AbortController().signal,
    emit: log.append,
  });
  return log.end();
}

describe("customer onboarding example", () => {
  it("has no validation issues", () => {
    expect(validateWorkflow(load(file), nodeRegistry)).toEqual([]);
  });

  it("welcomes a signup that has an email", async () => {
    const { status, nodes } = await run(load(file));
    expect(status).toBe("succeeded");
    expect(nodes.get("required" as NodeId)?.output).toMatchObject({ count: 2 });
    expect(nodes.get("welcome" as NodeId)?.output).toMatchObject({ to: "ada@example.com" });
    expect(nodes.get("alert" as NodeId)?.status).toBe("skipped");
  });

  it("alerts support when the email is missing", async () => {
    const { status, nodes } = await run(load(file.replace("ada@example.com", "")));
    expect(status).toBe("succeeded");
    expect(nodes.get("alert" as NodeId)?.status).toBe("succeeded");
    expect(nodes.get("welcome" as NodeId)?.status).toBe("skipped");
  });
});
