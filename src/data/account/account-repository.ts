import { isEqualJson } from "@/domain/workflow/equal";
import { copyName } from "@/domain/workflow/naming";
import type { RunMeta, RunRecord, StoredStatus } from "@/domain/simulator/history";
import type { Workflow, WorkflowGraph } from "@/domain/workflow/types";
import {
  RevisionConflictError,
  WorkflowNotFoundError,
  type AccountStorage,
  type ImportedWorkflow,
  type UnsentDraft,
  type WorkflowRepository,
} from "../repository";
import { browserLocks, type Locks } from "./locks";
import type { Outbox, OutboxEntry } from "./outbox";

/** The server, plus what only this browser knows about one user's edits. */
export interface RemoteRepository extends WorkflowRepository {
  importWorkflow(input: ImportedWorkflow): Promise<{ created: boolean }>;
}

const lockName = (id: string) => `flowforge-draft:${id}`;

/**
 * A signed-in user's storage: the server, with edits it has not confirmed kept
 * in this browser under that user's id. A stored edit is sent only if the
 * draft on the server has not moved; otherwise the user decides.
 */
export class AccountRepository implements WorkflowRepository {
  readonly decidesInterrupted;
  readonly saveEveryMs;
  readonly partialBytesPerSecond;
  readonly account: AccountStorage;

  constructor(
    private readonly userId: string,
    private readonly server: RemoteRepository,
    private readonly outbox: Outbox,
    private readonly locks: Locks = browserLocks,
  ) {
    this.decidesInterrupted = server.decidesInterrupted;
    this.saveEveryMs = server.saveEveryMs;
    this.partialBytesPerSecond = server.partialBytesPerSecond;
    this.account = {
      userId,
      importWorkflow: (input) => server.importWorkflow(input),
      openDraft: (workflowId, name) => this.openDraft(workflowId, name),
      sendUnsent: () => this.sendUnsent(),
      countUnsent: async () => (await outbox.list(userId)).length,
      discardAllUnsent: async () => {
        for (const entry of await outbox.list(userId)) await outbox.remove(userId, entry.id);
      },
      keepAsCopy: (id) => this.keepAsCopy(id),
      discard: (id) => outbox.remove(userId, id),
    };
  }

  private openDraft(workflowId: string, name: string) {
    const id = crypto.randomUUID();
    const { outbox, userId } = this;
    const lock = this.locks.hold(lockName(id));
    /** One write at a time, so an older graph never lands after a newer one. */
    let queue: Promise<unknown> = lock;
    let latest: WorkflowGraph | null = null;
    const then = (work: () => Promise<unknown>) => {
      queue = queue.then(work).catch(() => {});
      return queue.then(() => {});
    };
    return {
      keep: (graph: WorkflowGraph, baseRevision: number) => {
        latest = graph;
        const entry = { id, userId, workflowId, name, baseRevision, graph, updatedAt: Date.now() };
        return then(() => outbox.put(entry));
      },
      saved: (graph: WorkflowGraph) =>
        then(async () => {
          if (latest === graph) await outbox.remove(userId, id);
        }),
      discard: () => {
        latest = null;
        return then(() => outbox.remove(userId, id));
      },
      close: () => void then(async () => (await lock)()),
    };
  }

  /**
   * Sends the edits that no editor is holding. Returns those that cannot be
   * sent without overwriting something, for the user to decide about.
   */
  private async sendUnsent(workflowId?: string): Promise<UnsentDraft[]> {
    const conflicts: UnsentDraft[] = [];
    const entries = await this.outbox.list(this.userId, workflowId);
    for (const entry of entries.sort((a, b) => a.updatedAt - b.updatedAt)) {
      await this.locks.ifFree(lockName(entry.id), async () => {
        // It may have been sent while this tab waited.
        if (!(await this.outbox.find(this.userId, entry.id))) return;
        const outcome = await this.send(entry);
        if (outcome === "sent") await this.outbox.remove(this.userId, entry.id);
        else if (outcome) conflicts.push(outcome);
      });
    }
    return conflicts;
  }

  /** "sent", a conflict to show, or null when the server could not be reached. */
  private async send(entry: OutboxEntry): Promise<"sent" | UnsentDraft | null> {
    const { id, workflowId, name, graph, updatedAt, baseRevision } = entry;
    const conflict = (deleted: boolean) => ({ id, workflowId, name, updatedAt, deleted });
    try {
      const { draft } = await this.server.get(workflowId);
      if (isEqualJson(draft.graph, graph)) return "sent";
      if (draft.revision !== baseRevision) return conflict(false);
      await this.server.saveDraft(workflowId, baseRevision, graph);
      return "sent";
    } catch (error) {
      if (error instanceof WorkflowNotFoundError) return conflict(true);
      if (error instanceof RevisionConflictError) return conflict(false);
      return null;
    }
  }

  private async keepAsCopy(id: string): Promise<Workflow> {
    const entry = await this.outbox.find(this.userId, id);
    if (!entry) throw new WorkflowNotFoundError(id);
    const names = (await this.server.list()).map((item) => item.name);
    const copy = await this.server.create({ name: copyName(entry.name, names), graph: entry.graph });
    await this.outbox.remove(this.userId, id);
    return copy;
  }

  async saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph) {
    try {
      return await this.server.saveDraft(id, expectedRevision, graph);
    } catch (error) {
      if (!(error instanceof RevisionConflictError)) throw error;
      // A save whose answer was lost looks like a conflict with itself.
      const { draft } = await this.server.get(id);
      if (draft.revision === expectedRevision + 1 && isEqualJson(draft.graph, graph)) return draft;
      throw error;
    }
  }

  /** Waiting edits go first, so that what opens includes them. */
  async get(id: string) {
    await this.sendUnsent(id).catch(() => {});
    return this.server.get(id);
  }

  async delete(id: string) {
    await this.server.delete(id);
    for (const entry of await this.outbox.list(this.userId, id)) {
      await this.outbox.remove(this.userId, entry.id);
    }
  }

  list = () => this.server.list();
  getRaw = (id: string) => this.server.getRaw(id);
  create = (input: Parameters<WorkflowRepository["create"]>[0]) => this.server.create(input);
  rename = (id: string, name: string) => this.server.rename(id, name);
  publish = (id: string, revision: number) => this.server.publish(id, revision);
  listVersions = (id: string) => this.server.listVersions(id);
  getVersion = (id: string, version: number) => this.server.getVersion(id, version);
  saveRun = (record: Omit<RunRecord, "size">) => this.server.saveRun(record);
  listRuns = (workflowId: string): Promise<RunMeta[]> => this.server.listRuns(workflowId);
  getRun = (workflowId: string, runId: string) => this.server.getRun(workflowId, runId);
  setRunStatus = (workflowId: string, runId: string, status: StoredStatus) =>
    this.server.setRunStatus(workflowId, runId, status);
  heartbeat = async (workflowId: string, runId: string) =>
    this.server.heartbeat?.(workflowId, runId);
  deleteRun = (workflowId: string, runId: string) => this.server.deleteRun(workflowId, runId);
  deleteRuns = (workflowId: string) => this.server.deleteRuns(workflowId);
}
