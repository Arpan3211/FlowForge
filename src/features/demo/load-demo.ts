import demo from "../../../examples/customer-onboarding.json";
import type { WorkflowRepository } from "@/data/repository";
import type { ForcedFailure } from "@/domain/simulator/types";
import { copyName } from "@/domain/workflow/naming";
import { parseWorkflowFile } from "@/domain/workflow/transfer";
import type { NodeId, WorkflowGraph } from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import { runInstantly } from "./instant-run";

const ACCOUNT_NODE = "create" as NodeId;
const TRIGGER_NODE = "signup" as NodeId;

/** The same workflow, for a signup that left out the email address. */
function withoutEmail(graph: WorkflowGraph): WorkflowGraph {
  const trigger = graph.nodes[TRIGGER_NODE]!;
  const samplePayload = JSON.stringify({ name: "Grace Hopper", email: "", plan: "free" }, null, 2);
  const changed = { ...trigger, config: { ...trigger.config, samplePayload } };
  return { ...graph, nodes: { ...graph.nodes, [TRIGGER_NODE]: changed } };
}

const failing = (attempts: number) =>
  new Map<NodeId, ForcedFailure>([[ACCOUNT_NODE, { kind: "error", attempts }]]);

/** Oldest first, so the successful run heads the history. */
const SCENARIOS = [
  {
    note: "Account service down. Every attempt fails: try Retry.",
    forced: failing(Number.MAX_SAFE_INTEGER),
    change: (graph: WorkflowGraph) => graph,
  },
  { note: "No email address: support is alerted.", forced: undefined, change: withoutEmail },
  {
    note: "Welcome path. The first attempt fails, the retry works.",
    forced: failing(1),
    change: (graph: WorkflowGraph) => graph,
  },
];

/** Adds the example workflow with simulated runs of both branches. */
export async function loadDemo(repository: WorkflowRepository, now = Date.now()) {
  const parsed = parseWorkflowFile(JSON.stringify(demo), nodeRegistry);
  if (!parsed.ok) throw new Error(parsed.error);
  const { graph } = parsed.workflow;

  const names = (await repository.list()).map((item) => item.name);
  const name = names.includes(parsed.workflow.name)
    ? copyName(parsed.workflow.name, names)
    : parsed.workflow.name;
  const { summary } = await repository.create({ name, graph });

  for (const [index, { note, forced, change }] of SCENARIOS.entries()) {
    const startedAt = now - (SCENARIOS.length - index) * 60_000;
    const source = { kind: "draft" } as const;
    const { status, events } = await runInstantly(
      { graph: change(graph), catalog: nodeRegistry, source, ...(forced && { forced }) },
      startedAt,
    );
    await repository.saveRun({
      id: crypto.randomUUID(),
      workflowId: summary.id,
      source,
      status,
      startedAt,
      events,
      note,
    });
  }
  return summary;
}
