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

/** Kept as loose as a real store, so damaged data can exist here too. */
interface StoredRecord {
  summary: Record<string, unknown>;
  draft: Record<string, unknown>;
  versions?: Version[];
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

  async publish(id: string, expectedRevision: number): Promise<Version> {
    const item = this.require(id);
    const workflow = readWorkflow(id, item.summary, item.draft);
    if (workflow.draft.revision !== expectedRevision) throw new RevisionConflictError(id);

    const versions = (item.versions ??= []);
    const version = newVersion(workflow, versions.map((v) => v.version), this.options);
    versions.push(structuredClone(version));
    return version;
  }

  async listVersions(id: string): Promise<VersionEntry[]> {
    return structuredClone(versionEntries(this.items.get(id)?.versions ?? []));
  }

  async getVersion(id: string, version: number): Promise<Version> {
    const row = this.items.get(id)?.versions?.find((item) => item.version === version);
    return structuredClone(readVersion(id, row));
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
