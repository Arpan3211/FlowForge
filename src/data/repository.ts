import type { RunMeta, RunRecord, StoredStatus } from "@/domain/simulator/history";
import type {
  Draft,
  Version,
  VersionEntry,
  Workflow,
  WorkflowGraph,
  WorkflowSummary,
} from "@/domain/workflow/types";

export interface NewWorkflow {
  name: string;
  graph?: WorkflowGraph;
}

/** Run logs, already masked by the simulator. */
export interface RunHistory {
  /**
   * Adds or replaces a run, then deletes the oldest ones beyond the limits.
   * False when this run alone is too large to keep.
   */
  saveRun(record: Omit<RunRecord, "size">): Promise<boolean>;
  /** Newest first, without events. Unreadable entries are left out. */
  listRuns(workflowId: string): Promise<RunMeta[]>;
  getRun(workflowId: string, runId: string): Promise<RunRecord>;
  setRunStatus(workflowId: string, runId: string, status: StoredStatus): Promise<void>;
  deleteRun(workflowId: string, runId: string): Promise<void>;
  deleteRuns(workflowId: string): Promise<void>;
  /** Says a run is still alive, to a store that cannot see the tab's lock. */
  heartbeat?(workflowId: string, runId: string): Promise<void>;
  /** True when the store itself decides that a run was interrupted. */
  readonly decidesInterrupted?: boolean;
  /** How often to write a run in progress, when not the default. */
  readonly saveEveryMs?: number;
  /** Set when writes cost bandwidth: large runs in progress are then written less often. */
  readonly partialBytesPerSecond?: number;
}

export interface ImportedWorkflow extends NewWorkflow {
  /** The same key is imported once, however often it is sent. */
  importKey: string;
}

/** An edit waiting in this browser that would overwrite a newer draft. */
export interface UnsentDraft {
  id: string;
  workflowId: string;
  name: string;
  updatedAt: number;
  /** Its workflow no longer exists. */
  deleted: boolean;
}

/** One open editor's copy of what the server has not confirmed. */
export interface DraftSession {
  keep(graph: WorkflowGraph, baseRevision: number): Promise<void>;
  /** Forgets the copy, if this graph is still the latest one. */
  saved(graph: WorkflowGraph): Promise<void>;
  discard(): Promise<void>;
  /** The editor is gone; anything left may be sent by someone else. */
  close(): void;
}

/** What a signed-in user's storage can do beyond the common interface. */
export interface AccountStorage {
  readonly userId: string;
  importWorkflow(input: ImportedWorkflow): Promise<{ created: boolean }>;
  openDraft(workflowId: string, name: string): DraftSession;
  sendUnsent(): Promise<UnsentDraft[]>;
  countUnsent(): Promise<number>;
  discardAllUnsent(): Promise<void>;
  keepAsCopy(id: string): Promise<Workflow>;
  discard(id: string): Promise<void>;
}

export class RunNotFoundError extends Error {
  override name = "RunNotFoundError";
  constructor() {
    super("This run cannot be read.");
  }
}

/**
 * Workflows, drafts and versions. Everything is async and returns domain
 * objects, so it can be backed by IndexedDB or by the HTTP API.
 */
export interface WorkflowStore {
  /** Most recently updated first. Never fails because of one bad record. */
  list(): Promise<WorkflowSummary[]>;
  /** Fails with CorruptWorkflowError if the stored data cannot be read. */
  get(id: string): Promise<Workflow>;
  /** Stored data exactly as it is, unvalidated, so damaged work can be rescued. */
  getRaw(id: string): Promise<unknown>;
  create(input: NewWorkflow): Promise<Workflow>;
  rename(id: string, name: string): Promise<void>;
  delete(id: string): Promise<void>;
  /** Fails with RevisionConflictError if someone else saved in the meantime. */
  saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft>;
  /**
   * Copies the stored draft, without sample output, into the next version. Fails
   * with RevisionConflictError unless the draft is still at `expectedRevision`,
   * and with AlreadyPublishedError if that revision has a version already.
   * There is deliberately no way to change a version afterwards.
   */
  publish(id: string, expectedRevision: number): Promise<Version>;
  /** Newest first. Never fails because of one bad record. */
  listVersions(id: string): Promise<VersionEntry[]>;
  getVersion(id: string, version: number): Promise<Version>;
}

/** The only way the UI reaches storage. */
export interface WorkflowRepository extends WorkflowStore, RunHistory {
  /** Present when the work is saved to an account. */
  readonly account?: AccountStorage;
}

/** Storage in this browser, which the person using it may empty. */
export interface LocalWorkflowRepository extends WorkflowRepository {
  /** Deletes every workflow, version and run. */
  clear(): Promise<void>;
}

export class SignedOutError extends Error {
  override name = "SignedOutError";
}

/** Offline, or the server failed. The request may be tried again. */
export class ServerUnavailableError extends Error {
  override name = "ServerUnavailableError";
}

export class AlreadyPublishedError extends Error {
  override name = "AlreadyPublishedError";
  constructor() {
    super("This draft is already published.");
  }
}

export class QuotaExceededError extends Error {
  override name = "QuotaExceededError";
  constructor(message = "Your storage is full. Delete a workflow to free space.") {
    super(message);
  }
}

export class VersionNotFoundError extends Error {
  override name = "VersionNotFoundError";
  constructor() {
    super("This version does not exist.");
  }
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

export class CorruptWorkflowError extends Error {
  override name = "CorruptWorkflowError";
  constructor(
    readonly workflowId: string,
    readonly reason: string,
  ) {
    super("This workflow’s saved data is damaged. Open it to download the data or delete it.");
  }
}

/** A write was refused because get() could not have read it back. */
export class InvalidGraphError extends Error {
  override name = "InvalidGraphError";
  constructor(readonly reason: string) {
    super(`The workflow was not saved: ${reason}`);
  }
}

export interface RepositoryOptions {
  now?: () => Date;
  createId?: () => string;
}
