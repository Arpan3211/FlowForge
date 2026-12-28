import Dexie, { type EntityTable } from "dexie";
import type { Draft, WorkflowSummary } from "@/domain/workflow/types";

/** Summaries and graphs live in separate tables so listing stays cheap. */
export class FlowForgeDatabase extends Dexie {
  workflows!: EntityTable<WorkflowSummary, "id">;
  drafts!: EntityTable<Draft, "workflowId">;

  constructor(name = "flowforge") {
    super(name);
    this.version(1).stores({
      workflows: "id, updatedAt",
      drafts: "workflowId",
    });
  }
}
