import { workflowNameSchema } from "@/domain/workflow/schema";
import type { Draft, Workflow, WorkflowGraph, WorkflowSummary } from "@/domain/workflow/types";
import { newWorkflow } from "../records";
import {
  RevisionConflictError,
  WorkflowNotFoundError,
  type NewWorkflow,
  type RepositoryOptions,
  type WorkflowRepository,
} from "../repository";

/** In-memory implementation for tests. Copies on the way in and out. */
export class MemoryWorkflowRepository implements WorkflowRepository {
  private readonly items = new Map<string, Workflow>();

  constructor(private readonly options: RepositoryOptions = {}) {}

  async list(): Promise<WorkflowSummary[]> {
    return [...this.items.values()]
      .map((item) => ({ ...item.summary }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Workflow> {
    return structuredClone(this.require(id));
  }

  async create(input: NewWorkflow): Promise<Workflow> {
    const workflow = newWorkflow(input, this.options);
    this.items.set(workflow.summary.id, structuredClone(workflow));
    return workflow;
  }

  async rename(id: string, name: string): Promise<void> {
    const item = this.require(id);
    item.summary.name = workflowNameSchema.parse(name);
    item.summary.updatedAt = this.timestamp();
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }

  async saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft> {
    const item = this.require(id);
    if (item.draft.revision !== expectedRevision) throw new RevisionConflictError(id);

    item.draft = { workflowId: id, revision: expectedRevision + 1, graph: structuredClone(graph) };
    item.summary.nodeCount = Object.keys(graph.nodes).length;
    item.summary.updatedAt = this.timestamp();
    return structuredClone(item.draft);
  }

  private require(id: string): Workflow {
    const item = this.items.get(id);
    if (!item) throw new WorkflowNotFoundError(id);
    return item;
  }

  private timestamp(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
}
