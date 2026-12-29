import type { ClientSession, Db, MongoClient } from "mongodb";
import {
  checkGraph,
  newVersion,
  newWorkflow,
  readSummary,
  readVersion,
  readWorkflow,
  versionEntries,
} from "@/data/records";
import {
  AlreadyPublishedError,
  CorruptWorkflowError,
  InvalidGraphError,
  QuotaExceededError,
  RevisionConflictError,
  WorkflowNotFoundError,
  type ImportedWorkflow,
  type NewWorkflow,
  type RepositoryOptions,
  type WorkflowStore,
} from "@/data/repository";
import { workflowNameSchema } from "@/domain/workflow/schema";
import { validateWorkflow } from "@/domain/workflow/validation";
import type {
  Draft,
  Version,
  VersionEntry,
  Workflow,
  WorkflowGraph,
  WorkflowSummary,
} from "@/domain/workflow/types";
import { nodeRegistry } from "@/nodes/registry";
import type { CipherBox } from "../crypto";
import { decodeGraph, encodeGraph } from "./graph-codec";

export const MAX_WORKFLOWS = 100;
export const MAX_VERSIONS = 50;
const PAGE_SIZE = 20;
/** Keeps a page of graphs under the 4.5 MB response limit of the host. */
const PAGE_BYTES = 3_000_000;
/** Charged per stored document, so many tiny ones are not free. */
const OVERHEAD = 512;

export interface WorkflowDoc {
  _id: string;
  userId: string;
  name: string;
  nodeCount: number;
  createdAt: string;
  updatedAt: string;
  revision: number;
  graph: string;
  /** The highest version number used. */
  lastVersion: number;
  publishedRevision?: number;
  /** Set on an imported workflow, so that importing again finds it. */
  importKey?: string;
  bytes: number;
}

interface VersionDoc {
  userId: string;
  workflowId: string;
  version: number;
  name: string;
  publishedAt: string;
  graph: string;
  bytes: number;
}

/** What one user has stored. Every write changes it in the same transaction. */
export interface UsageDoc {
  _id: string;
  bytes: number;
  workflows: number;
}

export interface Page<T> {
  items: T[];
  next: string | null;
}

export interface MongoStoreOptions extends RepositoryOptions {
  box: CipherBox;
  quotaBytes: number;
}

const sizeOf = (graph: string) => Buffer.byteLength(graph) + OVERHEAD;

/** One user's workflows. Every query names the user, so no id can cross over. */
export class MongoWorkflowRepository implements WorkflowStore {
  constructor(
    private readonly client: MongoClient,
    private readonly db: Db,
    private readonly userId: string,
    private readonly options: MongoStoreOptions,
  ) {}

  private get workflows() {
    return this.db.collection<WorkflowDoc>("workflows");
  }
  private get versions() {
    return this.db.collection<VersionDoc>("versions");
  }
  private get usage() {
    return this.db.collection<UsageDoc>("usage");
  }

  async list(): Promise<WorkflowSummary[]> {
    const items: WorkflowSummary[] = [];
    let after: string | undefined;
    do {
      const page = await this.listPage(after);
      items.push(...page.items);
      after = page.next ?? undefined;
    } while (after);
    return items;
  }

  /** In id order, which does not shift while pages are being read. */
  async listPage(after?: string, size = 50): Promise<Page<WorkflowSummary>> {
    const rows = await this.workflows
      .find(
        { userId: this.userId, ...(after ? { _id: { $gt: after } } : {}) },
        { projection: { name: 1, nodeCount: 1, createdAt: 1, updatedAt: 1 } },
      )
      .sort({ _id: 1 })
      .limit(size + 1)
      .toArray();
    const items = rows.slice(0, size).map(({ _id, ...row }) => readSummary({ ...row, id: _id }));
    return { items, next: rows.length > size ? rows[size - 1]!._id : null };
  }

  async get(id: string): Promise<Workflow> {
    return this.read(id, await this.find(id));
  }

  async getRaw(id: string): Promise<unknown> {
    const doc = await this.find(id);
    if (!doc) throw new WorkflowNotFoundError(id);
    const { graph, ...summary } = doc;
    const versions = await this.versionDocs(id);
    return {
      summary,
      draft: { workflowId: id, revision: doc.revision, graph: this.decodeRaw(graph) },
      versions: versions.items.map((row) => ({ ...row, graph: this.decodeRaw(row.graph) })),
    };
  }

  create(input: NewWorkflow): Promise<Workflow> {
    return this.insert(input).then((result) => result.workflow!);
  }

  async importWorkflow({ importKey, ...input }: ImportedWorkflow): Promise<{ created: boolean }> {
    return { created: (await this.insert(input, importKey)).created };
  }

  private async insert(input: NewWorkflow, importKey?: string) {
    const workflow = newWorkflow(input, this.options);
    const { id, ...summary } = workflow.summary;
    const graph = encodeGraph(workflow.draft.graph, this.options.box, this.userId);
    const bytes = sizeOf(graph);
    return this.write(async (session) => {
      if (importKey) {
        const found = await this.workflows.findOne(
          { userId: this.userId, importKey },
          { session, projection: { _id: 1 } },
        );
        if (found) return { created: false, workflow: null };
      }
      // Writes the usage record, so two imports of one key cannot both pass.
      await this.reserve(session, bytes, 1);
      await this.workflows.insertOne(
        {
          ...summary,
          _id: id,
          userId: this.userId,
          revision: 1,
          graph,
          lastVersion: 0,
          bytes,
          ...(importKey && { importKey }),
        },
        { session },
      );
      return { created: true, workflow };
    });
  }

  async rename(id: string, name: string): Promise<void> {
    const result = await this.workflows.updateOne(
      { _id: id, userId: this.userId },
      { $set: { name: workflowNameSchema.parse(name), updatedAt: this.timestamp() } },
    );
    if (!result.matchedCount) throw new WorkflowNotFoundError(id);
  }

  /** The workflow, its versions, runs and logs go together or not at all. */
  async delete(id: string): Promise<void> {
    const mine = { userId: this.userId, workflowId: id };
    await this.write(async (session) => {
      const doc = await this.workflows.findOneAndDelete(
        { _id: id, userId: this.userId },
        { session },
      );
      if (!doc) throw new WorkflowNotFoundError(id);

      // A real write: a run being uploaded at the same time has to start over.
      const runUsage = this.db.collection<{ _id: string }>("runUsage");
      await runUsage.updateOne(
        { _id: this.userId },
        { $inc: { writes: 1 } },
        { upsert: true, session },
      );
      const total = async (name: string) => {
        const [sum] = await this.db
          .collection(name)
          .aggregate<{ bytes: number }>(
            [{ $match: mine }, { $group: { _id: null, bytes: { $sum: "$bytes" } } }],
            { session },
          )
          .toArray();
        return sum?.bytes ?? 0;
      };
      const freed = doc.bytes + (await total("versions"));
      const runBytes = await total("runs");
      for (const name of ["versions", "runs", "runLogs", "deletedRuns"]) {
        await this.db.collection(name).deleteMany(mine, { session });
      }
      await runUsage.updateOne({ _id: this.userId }, { $inc: { bytes: -runBytes } }, { session });
      await this.reserve(session, -freed, -1);
    });
  }

  saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft> {
    return this.write(async (session) => {
      const doc = await this.find(id, session);
      if (!doc) throw new WorkflowNotFoundError(id);
      if (doc.revision !== expectedRevision) throw new RevisionConflictError(id);

      const checked = checkGraph(graph);
      const stored = encodeGraph(checked, this.options.box, this.userId);
      const bytes = sizeOf(stored);
      await this.reserve(session, bytes - doc.bytes);
      const revision = expectedRevision + 1;
      const result = await this.workflows.updateOne(
        { _id: id, userId: this.userId, revision: expectedRevision },
        {
          $set: {
            revision,
            graph: stored,
            bytes,
            nodeCount: Object.keys(checked.nodes).length,
            updatedAt: this.timestamp(),
          },
        },
        { session },
      );
      if (!result.matchedCount) throw new RevisionConflictError(id);
      return { workflowId: id, revision, graph: checked };
    });
  }

  /** Validated here with the same rules as in the editor. */
  publish(id: string, expectedRevision: number): Promise<Version> {
    return this.write(async (session) => {
      const doc = await this.find(id, session);
      const workflow = this.read(id, doc);
      if (doc!.revision !== expectedRevision) throw new RevisionConflictError(id);
      if (doc!.publishedRevision === expectedRevision) throw new AlreadyPublishedError();

      const errors = validateWorkflow(workflow.draft.graph, nodeRegistry).filter(
        (issue) => issue.severity === "error",
      );
      if (errors.length > 0) {
        throw new InvalidGraphError(`it has ${errors.length} validation error(s)`);
      }
      const count = await this.versions.countDocuments(
        { userId: this.userId, workflowId: id },
        { session },
      );
      if (count >= MAX_VERSIONS) {
        throw new QuotaExceededError(`A workflow keeps at most ${MAX_VERSIONS} versions.`);
      }

      const version = newVersion(workflow, [doc!.lastVersion], this.options);
      const graph = encodeGraph(version.graph, this.options.box, this.userId);
      const bytes = sizeOf(graph);
      await this.reserve(session, bytes);
      const { name, publishedAt } = version;
      await this.versions.insertOne(
        {
          userId: this.userId,
          workflowId: id,
          version: version.version,
          name,
          publishedAt,
          graph,
          bytes,
        },
        { session },
      );
      // Two publishers both write this document, so one is retried and refused.
      await this.workflows.updateOne(
        { _id: id, userId: this.userId },
        { $set: { lastVersion: version.version, publishedRevision: expectedRevision } },
        { session },
      );
      return version;
    });
  }

  async listVersions(id: string): Promise<VersionEntry[]> {
    const entries: VersionEntry[] = [];
    let before: number | undefined;
    do {
      const page = await this.versionsPage(id, before);
      entries.push(...page.items);
      before = page.next === null ? undefined : Number(page.next);
    } while (before);
    return entries;
  }

  /** Newest first. */
  async versionsPage(id: string, before?: number): Promise<Page<VersionEntry>> {
    const { items, next } = await this.versionDocs(id, before);
    return { items: versionEntries(items.map((row) => this.toRow(row))), next };
  }

  async getVersion(id: string, version: number): Promise<Version> {
    const doc = await this.versions.findOne({ userId: this.userId, workflowId: id, version });
    return readVersion(id, doc ? this.toRow(doc) : undefined);
  }

  private async versionDocs(id: string, before?: number) {
    const cursor = this.versions
      .find(
        {
          userId: this.userId,
          workflowId: id,
          ...(before ? { version: { $lt: before } } : {}),
        },
        { projection: { _id: 0 } },
      )
      .sort({ version: -1 })
      .limit(PAGE_SIZE + 1);
    const items: VersionDoc[] = [];
    let size = 0;
    let more = false;
    for await (const doc of cursor) {
      size += doc.bytes;
      if (items.length === PAGE_SIZE || (items.length > 0 && size > PAGE_BYTES)) {
        more = true;
        break;
      }
      items.push(doc);
    }
    return { items, next: more ? String(items.at(-1)!.version) : null };
  }

  /** As the shared reader expects it. A damaged graph stays damaged. */
  private toRow(doc: VersionDoc) {
    const { workflowId, version, name, publishedAt } = doc;
    let graph: unknown;
    try {
      graph = decodeGraph(doc.graph, this.options.box, this.userId);
    } catch {
      graph = null;
    }
    return { workflowId, version, name, publishedAt, graph };
  }

  private decodeRaw(text: string): unknown {
    try {
      return decodeGraph(text, this.options.box, this.userId);
    } catch {
      return text;
    }
  }

  private read(id: string, doc: WorkflowDoc | null): Workflow {
    if (!doc) throw new WorkflowNotFoundError(id);
    let graph: unknown;
    try {
      graph = decodeGraph(doc.graph, this.options.box, this.userId);
    } catch {
      throw new CorruptWorkflowError(id, "the stored graph cannot be decoded");
    }
    const { name, nodeCount, createdAt, updatedAt, revision } = doc;
    return readWorkflow(
      id,
      { id, name, nodeCount, createdAt, updatedAt },
      { workflowId: id, revision, graph },
    );
  }

  private find(id: string, session?: ClientSession) {
    return this.workflows.findOne({ _id: id, userId: this.userId }, { session });
  }

  /** A transaction, retried by the driver when two of them collide. */
  private async write<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    // Made outside, so that transactions never race to create it.
    await this.usage.updateOne(
      { _id: this.userId },
      { $setOnInsert: { bytes: 0, workflows: 0 } },
      { upsert: true },
    );
    return this.client.withSession((session) => session.withTransaction(() => work(session)));
  }

  /**
   * Takes space, or gives it back when negative. The limits are part of the
   * update's filter, and an aborted transaction undoes it.
   */
  private async reserve(session: ClientSession, bytes: number, workflows = 0) {
    const result = await this.usage.updateOne(
      {
        _id: this.userId,
        ...(bytes > 0 ? { bytes: { $lte: this.options.quotaBytes - bytes } } : {}),
        ...(workflows > 0 ? { workflows: { $lt: MAX_WORKFLOWS } } : {}),
      },
      { $inc: { bytes, workflows } },
      { session },
    );
    if (!result.matchedCount) throw new QuotaExceededError();
  }

  private timestamp(): string {
    return (this.options.now?.() ?? new Date()).toISOString();
  }
}
