import { workflowNameSchema } from "@/domain/workflow/schema";
import type { Draft, Workflow, WorkflowGraph, WorkflowSummary } from "@/domain/workflow/types";
import { checkGraph, newestFirst, newWorkflow, readSummary, readWorkflow } from "../records";
import {
  RevisionConflictError,
  WorkflowNotFoundError,
  type NewWorkflow,
  type RepositoryOptions,
  type WorkflowRepository,
} from "../repository";

/** Kept as loose as a real store, so damaged data can exist here too. */
interface StoredRecord {
  summary: Record<string, unknown>;
  draft: Record<string, unknown>;
}

/** In-memory implementation for tests. Copies on the way in and out. */
export class MemoryWorkflowRepository implements WorkflowRepository {
  private readonly items = new Map<string, StoredRecord>();

  constructor(private readonly options: RepositoryOptions = {}) {}

  async list(): Promise<WorkflowSummary[]> {
    return [...this.items]
      .map(([id, item]) => readSummary({ ...item.summary, id }))
      .sort(newestFirst);
  }

  async get(id: string): Promise<Workflow> {
    const item = this.items.get(id);
    return structuredClone(readWorkflow(id, item?.summary, item?.draft));
  }

  async getRaw(id: string): Promise<unknown> {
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

    const checked = checkGraph(graph);
    const draft = { workflowId: id, revision: expectedRevision + 1, graph: checked };
    item.draft = structuredClone(draft);
    item.summary.nodeCount = Object.keys(checked.nodes).length;
    item.summary.updatedAt = this.timestamp();
    return draft;
  }

  /** For tests: plants stored data that bypasses every check. */
  overwriteRaw(id: string, patch: Partial<StoredRecord>): void {
    Object.assign(this.require(id), structuredClone(patch));
  }

  private require(id: string): StoredRecord {
    const item = this.items.get(id);
    if (!item) throw new WorkflowNotFoundError(id);
    return item;
  }

  private timestamp(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
}
