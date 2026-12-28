import Dexie, { type EntityTable, type Table } from "dexie";
import type { Draft, Version, WorkflowSummary } from "@/domain/workflow/types";

/** Summaries and graphs live in separate tables so listing stays cheap. */
export class FlowForgeDatabase extends Dexie {
  workflows!: EntityTable<WorkflowSummary, "id">;
  drafts!: EntityTable<Draft, "workflowId">;
  versions!: Table<Version, [string, number]>;

  constructor(name = "flowforge") {
    super(name);
    this.version(1).stores({
      workflows: "id, updatedAt",
      drafts: "workflowId",
    });
    this.version(2).stores({
      versions: "[workflowId+version], workflowId",
    });
  }
}
