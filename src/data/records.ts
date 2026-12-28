import {
  draftSchema,
  versionSchema,
  workflowGraphSchema,
  workflowNameSchema,
  workflowSummarySchema,
} from "@/domain/workflow/schema";
import {
  emptyGraph,
  type Version,
  type VersionEntry,
  type Workflow,
  type WorkflowGraph,
  type WorkflowSummary,
} from "@/domain/workflow/types";
import {
  CorruptWorkflowError,
  InvalidGraphError,
  WorkflowNotFoundError,
  type NewWorkflow,
  type RepositoryOptions,
  RunNotFoundError,
  VersionNotFoundError,
} from "./repository";
import {
  MAX_HISTORY_SIZE,
  runEventsSchema,
  runMetaSchema,
  type RunMeta,
  type RunRecord,
} from "@/domain/simulator/history";
import { withoutSamples } from "@/domain/workflow/versions";

// The read and write rules shared by every local store.

const firstIssue = (error: { issues: { path: PropertyKey[]; message: string }[] }) => {
  const issue = error.issues[0];
  return `${issue?.path.map(String).join(".") || "data"}: ${issue?.message}`;
};

/** Every write goes through this, using the same schema as reads. */
export function checkGraph(graph: WorkflowGraph): WorkflowGraph {
  const result = workflowGraphSchema.safeParse(graph);
  if (!result.success) throw new InvalidGraphError(firstIssue(result.error));
  return result.data;
}

export function readWorkflow(id: string, summary: unknown, draft: unknown): Workflow {
  if (summary === undefined && draft === undefined) throw new WorkflowNotFoundError(id);

  const parsedSummary = workflowSummarySchema.safeParse(summary);
  if (!parsedSummary.success) {
    throw new CorruptWorkflowError(id, firstIssue(parsedSummary.error));
  }
  const parsedDraft = draftSchema.safeParse(draft);
  if (!parsedDraft.success) throw new CorruptWorkflowError(id, firstIssue(parsedDraft.error));

  return { summary: parsedSummary.data, draft: parsedDraft.data };
}

/** A bad row is still listed, so it can be opened and removed. */
export function readSummary(row: { id: string; name?: unknown }): WorkflowSummary {
  const result = workflowSummarySchema.safeParse(row);
  if (result.success) return result.data;

  const epoch = new Date(0).toISOString();
  return {
    id: row.id,
    name: typeof row.name === "string" && row.name ? row.name : "Unreadable workflow",
    nodeCount: 0,
    createdAt: epoch,
    updatedAt: epoch,
    damaged: true,
  };
}

export const newestFirst = (a: WorkflowSummary, b: WorkflowSummary) =>
  b.updatedAt.localeCompare(a.updatedAt);

export function newWorkflow(
  { name, graph = emptyGraph() }: NewWorkflow,
  { now = () => new Date(), createId = () => crypto.randomUUID() }: RepositoryOptions,
): Workflow {
  const id = createId();
  const timestamp = now().toISOString();
  const checked = checkGraph(graph);
  return {
    summary: {
      id,
      name: workflowNameSchema.parse(name),
      nodeCount: Object.keys(checked.nodes).length,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    draft: { workflowId: id, revision: 1, graph: checked },
  };
}

/** The next version of a stored draft. `taken` holds the numbers in use. */
export function newVersion(
  { summary, draft }: Workflow,
  taken: number[],
  { now = () => new Date() }: RepositoryOptions,
): Version {
  return {
    workflowId: summary.id,
    version: Math.max(0, ...taken) + 1,
    name: summary.name,
    publishedAt: now().toISOString(),
    graph: checkGraph(withoutSamples(draft.graph)),
  };
}

export function readVersion(id: string, row: unknown): Version {
  if (row === undefined) throw new VersionNotFoundError();
  const result = versionSchema.safeParse(row);
  if (!result.success) throw new CorruptWorkflowError(id, firstIssue(result.error));
  return result.data;
}

export function versionEntries(rows: { version: number }[]): VersionEntry[] {
  return rows
    .map((row): VersionEntry => {
      const result = versionSchema.safeParse(row);
      return result.success ? result.data : { damaged: true, version: row.version };
    })
    .sort((a, b) => b.version - a.version);
}

/** Splits a run into its listing entry and its log. Null when it is too large. */
export function toStoredRun({ events, ...meta }: Omit<RunRecord, "size">) {
  const size = JSON.stringify(events).length;
  if (size > MAX_HISTORY_SIZE) return null;
  return { meta: { ...meta, size } satisfies RunMeta, events };
}

export const readRunList = (rows: unknown[]): RunMeta[] =>
  rows
    .flatMap((row) => {
      const result = runMetaSchema.safeParse(row);
      return result.success ? [result.data as RunMeta] : [];
    })
    .sort((a, b) => b.startedAt - a.startedAt);

export function readRun(meta: unknown, events: unknown): RunRecord {
  const parsedMeta = runMetaSchema.safeParse(meta);
  if (!parsedMeta.success || !runEventsSchema.safeParse(events).success) {
    throw new RunNotFoundError();
  }
  // The stored events themselves: parsing would not add anything to them.
  return { ...(parsedMeta.data as RunMeta), events: events as RunRecord["events"] };
}
