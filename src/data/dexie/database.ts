import Dexie, { type EntityTable, type Table } from "dexie";
import type { RunMeta } from "@/domain/simulator/history";
import type { RunEvent } from "@/domain/simulator/types";
import type { Draft, Version, WorkflowSummary } from "@/domain/workflow/types";

export interface RunLogRow {
  workflowId: string;
  id: string;
  events: RunEvent[];
}

/** Summaries and graphs live in separate tables so listing stays cheap. */
export class FlowForgeDatabase extends Dexie {
  workflows!: EntityTable<WorkflowSummary, "id">;
  drafts!: EntityTable<Draft, "workflowId">;
  /** Each row also notes the draft revision it was published from. */
  versions!: Table<Version & { revision?: number }, [string, number]>;
  /** Listing entries and logs apart, so the history list stays cheap. */
  runs!: Table<RunMeta, [string, string]>;
  runLogs!: Table<RunLogRow, [string, string]>;

  constructor(name = "flowforge") {
    super(name);
    this.version(1).stores({
      workflows: "id, updatedAt",
      drafts: "workflowId",
    });
    this.version(2).stores({
      versions: "[workflowId+version], workflowId",
    });
    this.version(3).stores({
      runs: "[workflowId+id], workflowId",
      runLogs: "[workflowId+id], workflowId",
    });
  }
}
