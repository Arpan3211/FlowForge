import type { ClientSession, Db, MongoClient } from "mongodb";
import { readRun, readRunList } from "@/data/records";
import {
  InvalidGraphError,
  RunNotFoundError,
  WorkflowNotFoundError,
  type RunHistory,
} from "@/data/repository";
import {
  HEARTBEAT_STALE_MS,
  MAX_RUNS,
  runEventsSchema,
  runsToPrune,
  type RunMeta,
  type RunRecord,
  type StoredStatus,
} from "@/domain/simulator/history";
import { maskEvents } from "@/domain/simulator/mask-events";
import { nodeRegistry } from "@/nodes/registry";

/** Charged per run on top of its log, for its record and index entries. */
const OVERHEAD = 512;
/** How long a deleted run stays deleted against uploads still on their way. */
const REMEMBER_DELETED_MS = 24 * 60 * 60_000;

interface RunDoc {
  userId: string;
  workflowId: string;
  runId: string;
  source: RunMeta["source"];
  status: StoredStatus;
  startedAt: number;
  retryOf?: string;
  note?: string;
  size: number;
  bytes: number;
  eventCount: number;
  heartbeatAt: number;
}

interface LogDoc {
  userId: string;
  workflowId: string;
  runId: string;
  events: string;
}

/** Run history has its own total, so it can never use up room for workflows. */
export interface RunUsageDoc {
  _id: string;
  bytes: number;
  writes: number;
}

interface Options {
  quotaBytes: number;
  now?: () => Date;
}

/** A run that does not fit. Thrown to abandon the transaction. */
class NotKept extends Error {}

const finished = (status: StoredStatus) => status !== "running" && status !== "interrupted";

const toMeta = ({ runId, workflowId, source, status, startedAt, size, retryOf, note }: RunDoc) => ({
  id: runId,
  workflowId,
  source,
  status,
  startedAt,
  size,
  ...(retryOf && { retryOf }),
  ...(note && { note }),
});

const keyOf = (run: { workflowId: string; runId: string }) => `${run.workflowId}/${run.runId}`;

/** One user's run history. Every query names the user. */
export class MongoRunHistory implements RunHistory {
  constructor(
    private readonly client: MongoClient,
    private readonly db: Db,
    private readonly userId: string,
    private readonly options: Options,
  ) {}

  private get runs() {
    return this.db.collection<RunDoc>("runs");
  }
  private get logs() {
    return this.db.collection<LogDoc>("runLogs");
  }
  private get deleted() {
    return this.db.collection("deletedRuns");
  }
  private get usage() {
    return this.db.collection<RunUsageDoc>("runUsage");
  }

  /**
   * Safe to send again: a run is one record under its id, charged for its
   * present size. An upload that is older than what is stored changes nothing,
   * and neither does one for a run that has finished or was deleted.
   */
  async saveRun(record: Omit<RunRecord, "size">): Promise<boolean> {
    const { id: runId, workflowId, source, status, startedAt, retryOf, note } = record;
    const events = maskEvents(record.events, nodeRegistry);
    if (!runEventsSchema.safeParse(events).success) {
      throw new InvalidGraphError("the run log cannot be read");
    }
    const text = JSON.stringify(events);
    const bytes = Buffer.byteLength(text) + OVERHEAD;
    const key = { userId: this.userId, workflowId, runId };

    try {
      return await this.write(async (session, used) => {
        await this.requireWorkflow(workflowId, session);
        if (await this.deleted.findOne(key, { session })) return true;
        const existing = await this.runs.findOne(key, { session });
        if (existing) {
          const older =
            events.length < existing.eventCount ||
            (status === "running" && events.length === existing.eventCount);
          if (older || finished(existing.status)) return true;
        }
        if (bytes > this.options.quotaBytes) {
          await this.remove([key], session);
          await this.charge(-(existing?.bytes ?? 0), session);
          return false;
        }

        const doc: RunDoc = {
          ...key,
          source,
          status,
          startedAt,
          ...(retryOf && { retryOf }),
          ...(note && { note }),
          size: text.length,
          bytes,
          eventCount: events.length,
          heartbeatAt: this.time(),
        };
        await this.runs.replaceOne(key, doc, { upsert: true, session });
        await this.logs.replaceOne(key, { ...key, events: text }, { upsert: true, session });
        const total = used + bytes - (existing?.bytes ?? 0);
        const freed = await this.prune(key, total, session);
        await this.charge(total - used - freed, session);
        return true;
      });
    } catch (error) {
      if (error instanceof NotKept) return false;
      throw error;
    }
  }

  async listRuns(workflowId: string): Promise<RunMeta[]> {
    await this.settle(workflowId);
    const docs = await this.runs
      .find({ userId: this.userId, workflowId })
      .sort({ startedAt: -1 })
      .toArray();
    return readRunList(docs.map(toMeta));
  }

  async getRun(workflowId: string, runId: string): Promise<RunRecord> {
    await this.settle(workflowId);
    const key = { userId: this.userId, workflowId, runId };
    const doc = await this.runs.findOne(key);
    const log = await this.logs.findOne(key);
    if (!doc || !log) throw new RunNotFoundError();
    let events: unknown;
    try {
      events = JSON.parse(log.events);
    } catch {
      throw new RunNotFoundError();
    }
    return readRun(toMeta(doc), events);
  }

  /** Only "interrupted" can be asked for, and only the heartbeat decides it. */
  async setRunStatus(workflowId: string, runId: string): Promise<void> {
    await this.requireWorkflow(workflowId);
    await this.settle(workflowId, runId);
  }

  /** A tab that was silent for too long, and speaks again, is running after all. */
  async heartbeat(workflowId: string, runId: string): Promise<void> {
    await this.requireWorkflow(workflowId);
    await this.runs.updateOne(
      { userId: this.userId, workflowId, runId, status: { $in: ["running", "interrupted"] } },
      { $set: { status: "running", heartbeatAt: this.time() } },
    );
  }

  deleteRun(workflowId: string, runId: string): Promise<void> {
    return this.write(async (session) => {
      await this.requireWorkflow(workflowId, session);
      await this.discard(workflowId, [runId], session);
    });
  }

  deleteRuns(workflowId: string): Promise<void> {
    return this.write(async (session) => {
      await this.requireWorkflow(workflowId, session);
      const docs = await this.runs.find({ userId: this.userId, workflowId }, { session }).toArray();
      await this.discard(workflowId, docs.map((doc) => doc.runId), session);
    });
  }

  private async discard(workflowId: string, runIds: string[], session: ClientSession) {
    const expiresAt = new Date(Date.now() + REMEMBER_DELETED_MS);
    let freed = 0;
    for (const runId of runIds) {
      const key = { userId: this.userId, workflowId, runId };
      await this.deleted.updateOne(key, { $set: { expiresAt } }, { upsert: true, session });
      freed += (await this.runs.findOne(key, { session }))?.bytes ?? 0;
      await this.remove([key], session);
    }
    await this.charge(-freed, session);
  }

  private async remove(
    keys: { userId: string; workflowId: string; runId: string }[],
    session: ClientSession,
  ) {
    for (const { userId, workflowId, runId } of keys) {
      await this.runs.deleteOne({ userId, workflowId, runId }, { session });
      await this.logs.deleteOne({ userId, workflowId, runId }, { session });
    }
  }

  /**
   * Drops the oldest runs: beyond the count for this workflow, then beyond the
   * user's total across all of them. A run still alive is never chosen, nor is
   * the one being saved: if that does not fit, it is refused.
   */
  private async prune(
    saved: { workflowId: string; runId: string },
    total: number,
    session: ClientSession,
  ) {
    const { workflowId } = saved;
    const cutoff = this.time() - HEARTBEAT_STALE_MS;
    const docs = await this.runs.find({ userId: this.userId }, { session }).toArray();
    const entries = docs.map((doc) => ({
      ...toMeta(doc),
      id: keyOf(doc),
      size: doc.bytes,
      status:
        keyOf(doc) === keyOf(saved)
          ? ("running" as const)
          : doc.status === "running" && doc.heartbeatAt < cutoff
            ? ("interrupted" as const)
            : doc.status,
    }));
    const here = entries.filter((run) => run.workflowId === workflowId);
    const doomed = new Set(runsToPrune(here, MAX_RUNS, Infinity));
    const rest = entries.filter((run) => !doomed.has(run.id));
    for (const id of runsToPrune(rest, Infinity, this.options.quotaBytes)) doomed.add(id);

    const gone = docs.filter((doc) => doomed.has(keyOf(doc)));
    const freed = gone.reduce((sum, doc) => sum + doc.bytes, 0);
    // Only runs in progress are left, and they fill the whole budget.
    if (total - freed > this.options.quotaBytes) throw new NotKept();
    await this.remove(gone, session);
    return freed;
  }

  /** One atomic update, so a heartbeat arriving at the same moment wins or loses whole. */
  private async settle(workflowId: string, runId?: string) {
    await this.runs.updateMany(
      {
        userId: this.userId,
        workflowId,
        ...(runId && { runId }),
        status: "running",
        heartbeatAt: { $lt: this.time() - HEARTBEAT_STALE_MS },
      },
      { $set: { status: "interrupted" } },
    );
  }

  private async requireWorkflow(id: string, session?: ClientSession) {
    const found = await this.db
      .collection<{ _id: string; userId: string }>("workflows")
      .findOne({ _id: id, userId: this.userId }, { session, projection: { _id: 1 } });
    if (!found) throw new WorkflowNotFoundError(id);
  }

  private async charge(bytes: number, session: ClientSession) {
    if (bytes) await this.usage.updateOne({ _id: this.userId }, { $inc: { bytes } }, { session });
  }

  /**
   * A transaction that writes the usage record first, so that this user's run
   * writes go one at a time, without touching the record that drafts use.
   */
  private async write<T>(work: (session: ClientSession, used: number) => Promise<T>): Promise<T> {
    await this.usage.updateOne(
      { _id: this.userId },
      { $setOnInsert: { bytes: 0, writes: 0 } },
      { upsert: true },
    );
    return this.client.withSession((session) =>
      session.withTransaction(async () => {
        const before = await this.usage.findOneAndUpdate(
          { _id: this.userId },
          { $inc: { writes: 1 } },
          { session },
        );
        return work(session, before?.bytes ?? 0);
      }),
    );
  }

  private time(): number {
    return (this.options.now?.() ?? new Date()).getTime();
  }
}
