import Dexie, { type EntityTable } from "dexie";
import type { WorkflowGraph } from "@/domain/workflow/types";

/** An edit of an account workflow that the server has not confirmed. */
export interface OutboxEntry {
  /** One per open editor, so two tabs never overwrite each other's copy. */
  id: string;
  userId: string;
  workflowId: string;
  name: string;
  /** The draft revision the edit started from. */
  baseRevision: number;
  graph: WorkflowGraph;
  updatedAt: number;
}

/** Every read is by user: there is no way to ask for another one's entries. */
export class Outbox {
  private readonly db: Dexie & { entries: EntityTable<OutboxEntry, "id"> };

  constructor(name = "flowforge-outbox") {
    this.db = new Dexie(name) as Outbox["db"];
    this.db.version(1).stores({ entries: "id, userId, [userId+workflowId]" });
  }

  async put(entry: OutboxEntry): Promise<void> {
    await this.db.entries.put(entry);
  }

  list(userId: string, workflowId?: string): Promise<OutboxEntry[]> {
    return workflowId === undefined
      ? this.db.entries.where("userId").equals(userId).toArray()
      : this.db.entries.where("[userId+workflowId]").equals([userId, workflowId]).toArray();
  }

  async find(userId: string, id: string): Promise<OutboxEntry | undefined> {
    const entry = await this.db.entries.get(id);
    return entry?.userId === userId ? entry : undefined;
  }

  async remove(userId: string, id: string): Promise<void> {
    if (await this.find(userId, id)) await this.db.entries.delete(id);
  }
}
