import type { Draft, Workflow, WorkflowGraph, WorkflowSummary } from "@/domain/workflow/types";

export interface NewWorkflow {
  name: string;
  graph?: WorkflowGraph;
}

/**
 * The only way the UI reaches storage. Everything is async and returns domain
 * objects, so an HTTP implementation can replace IndexedDB.
 */
export interface WorkflowRepository {
  /** Most recently updated first. */
  list(): Promise<WorkflowSummary[]>;
  get(id: string): Promise<Workflow>;
  create(input: NewWorkflow): Promise<Workflow>;
  rename(id: string, name: string): Promise<void>;
  delete(id: string): Promise<void>;
  /** Fails with RevisionConflictError if someone else saved in the meantime. */
  saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft>;
}

export class WorkflowNotFoundError extends Error {
  override name = "WorkflowNotFoundError";
  constructor(readonly workflowId: string) {
    super("This workflow no longer exists.");
  }
}

export class RevisionConflictError extends Error {
  override name = "RevisionConflictError";
  constructor(readonly workflowId: string) {
    super("This workflow was changed somewhere else.");
  }
}

export interface RepositoryOptions {
  now?: () => Date;
  createId?: () => string;
}
