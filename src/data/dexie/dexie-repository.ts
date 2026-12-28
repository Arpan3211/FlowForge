import { workflowNameSchema } from "@/domain/workflow/schema";
import type {
  Draft,
  Version,
  VersionEntry,
  Workflow,
  WorkflowGraph,
  WorkflowSummary,
} from "@/domain/workflow/types";
import {
  checkGraph,
  newestFirst,
  newVersion,
  newWorkflow,
  readSummary,
  readVersion,
  readWorkflow,
  versionEntries,
} from "../records";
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
    return { ...record, versions: await this.versionRows(id) };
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
    const { workflows, drafts, versions } = this.db;
    await this.db.transaction("rw", workflows, drafts, versions, async () => {
      await workflows.delete(id);
      await drafts.delete(id);
      await versions.where("workflowId").equals(id).delete();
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

  publish(id: string, expectedRevision: number): Promise<Version> {
    const { workflows, drafts, versions } = this.db;
    return this.db.transaction("rw", workflows, drafts, versions, async () => {
      const workflow = readWorkflow(id, await workflows.get(id), await drafts.get(id));
      if (workflow.draft.revision !== expectedRevision) throw new RevisionConflictError(id);

      const taken = (await this.versionRows(id)).map((row) => row.version);
      const version = newVersion(workflow, taken, this.options);
      // `add` refuses to overwrite, which keeps versions immutable.
      await versions.add(version);
      return version;
    });
  }

  async listVersions(id: string): Promise<VersionEntry[]> {
    return versionEntries(await this.versionRows(id));
  }

  async getVersion(id: string, version: number): Promise<Version> {
    return readVersion(id, await this.db.versions.get([id, version]));
  }

  private versionRows(id: string) {
    return this.db.versions.where("workflowId").equals(id).toArray();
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
