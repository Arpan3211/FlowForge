import { workflowNameSchema } from "@/domain/workflow/schema";
import { emptyGraph, type Workflow } from "@/domain/workflow/types";
import type { NewWorkflow, RepositoryOptions } from "./repository";

/** Builds the stored records for a new workflow, shared by every local store. */
export function newWorkflow(
  { name, graph = emptyGraph() }: NewWorkflow,
  { now = () => new Date(), createId = () => crypto.randomUUID() }: RepositoryOptions,
): Workflow {
  const id = createId();
  const timestamp = now().toISOString();
  return {
    summary: {
      id,
      name: workflowNameSchema.parse(name),
      nodeCount: Object.keys(graph.nodes).length,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    draft: { workflowId: id, revision: 1, graph },
  };
}
