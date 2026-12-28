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
import { FlowForgeDatabase } from "./database";

export class DexieWorkflowRepository implements WorkflowRepository {
  constructor(
    private readonly db = new FlowForgeDatabase(),
    private readonly options: RepositoryOptions = {},
  ) {}

  async list(): Promise<WorkflowSummary[]> {
    // Not orderBy("updatedAt"): an index silently omits rows that lack the field.
    const rows = await this.db.workflows.toArray();
    return rows.map(readSummary).sort(newestFirst);
  }

  async get(id: string): Promise<Workflow> {
    const { summary, draft } = await this.read(id);
    return readWorkflow(id, summary, draft);
  }

  async getRaw(id: string): Promise<unknown> {
    const record = await this.read(id);
    if (!record.summary && !record.draft) throw new WorkflowNotFoundError(id);
    return record;
  }

  async create(input: NewWorkflow): Promise<Workflow> {
    const workflow = newWorkflow(input, this.options);
    await this.db.transaction("rw", this.db.workflows, this.db.drafts, async () => {
      await this.db.workflows.add(workflow.summary);
      await this.db.drafts.add(workflow.draft);
    });
    return workflow;
  }

  async rename(id: string, name: string): Promise<void> {
    const changed = await this.db.workflows.update(id, {
      name: workflowNameSchema.parse(name),
      updatedAt: this.timestamp(),
    });
    if (!changed) throw new WorkflowNotFoundError(id);
  }

  async delete(id: string): Promise<void> {
    await this.db.transaction("rw", this.db.workflows, this.db.drafts, async () => {
      await this.db.workflows.delete(id);
      await this.db.drafts.delete(id);
    });
  }

  saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft> {
    // Read and write in one transaction so the revision check cannot race.
    return this.db.transaction("rw", this.db.workflows, this.db.drafts, async () => {
      const current = await this.db.drafts.get(id);
      if (!current) throw new WorkflowNotFoundError(id);
      if (current.revision !== expectedRevision) throw new RevisionConflictError(id);

      const checked = checkGraph(graph);
      const draft: Draft = { workflowId: id, revision: expectedRevision + 1, graph: checked };
      await this.db.drafts.put(draft);
      await this.db.workflows.update(id, {
        nodeCount: Object.keys(checked.nodes).length,
        updatedAt: this.timestamp(),
      });
      return draft;
    });
  }

  private read(id: string) {
    return this.db.transaction("r", this.db.workflows, this.db.drafts, async () => ({
      summary: await this.db.workflows.get(id),
      draft: await this.db.drafts.get(id),
    }));
  }

  private timestamp(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
}
