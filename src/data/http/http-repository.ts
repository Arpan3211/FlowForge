import type {
  Draft,
  Version,
  VersionEntry,
  Workflow,
  WorkflowGraph,
  WorkflowSummary,
} from "@/domain/workflow/types";
import { newestFirst } from "../records";
import {
  AlreadyPublishedError,
  CorruptWorkflowError,
  InvalidGraphError,
  QuotaExceededError,
  RevisionConflictError,
  RunNotFoundError,
  ServerUnavailableError,
  SignedOutError,
  VersionNotFoundError,
  WorkflowNotFoundError,
  type ImportedWorkflow,
  type NewWorkflow,
  type WorkflowRepository,
} from "../repository";
import type { RunMeta, RunRecord, StoredStatus } from "@/domain/simulator/history";
import { API_HEADER, USER_HEADER, type ApiErrorBody } from "./codes";

/** The request was refused for its size. */
class TooLargeError extends Error {
  override name = "TooLargeError";
}

function toError(body: Partial<ApiErrorBody>, id: string): Error {
  const message = body.message ?? "The server could not be reached.";
  switch (body.code) {
    case "account_changed":
    case "signed_out":
      return new SignedOutError(message);
    case "not_found":
      return new WorkflowNotFoundError(id);
    case "version_not_found":
      return new VersionNotFoundError();
    case "run_not_found":
      return new RunNotFoundError();
    case "too_large":
      return new TooLargeError(message);
    case "revision_conflict":
      return new RevisionConflictError(id);
    case "already_published":
      return new AlreadyPublishedError();
    case "invalid_graph":
      return new InvalidGraphError(body.reason ?? message);
    case "corrupt":
      return new CorruptWorkflowError(id, body.reason ?? message);
    case "quota":
      return new QuotaExceededError(message);
    case undefined:
    case "server_error":
    case "unavailable":
      return new ServerUnavailableError(message);
    default:
      return new Error(message);
  }
}

interface Page<T> {
  items: T[];
  next: string | null;
}

interface Options {
  baseUrl?: string;
  fetch?: typeof fetch;
  /** The account this tab was opened for. The server refuses any other. */
  userId?: string;
  /** The session ended, or now belongs to someone else. */
  onSignedOut?: () => void;
}

/**
 * The same interface as the browser stores, over the workflow API. Not used by
 * the screens yet: that comes with signing in and importing (step 4).
 */
export class HttpWorkflowRepository implements WorkflowRepository {
  readonly decidesInterrupted = true;
  /** Each write sends the whole log, so less often than to a local store. */
  readonly saveEveryMs = 5000;
  readonly partialBytesPerSecond = 10_000;

  constructor(private readonly options: Options = {}) {}

  async list(): Promise<WorkflowSummary[]> {
    return (await this.pages<WorkflowSummary>("", "cursor")).sort(newestFirst);
  }

  get(id: string): Promise<Workflow> {
    return this.send("GET", `/${encodeURIComponent(id)}`, id);
  }

  getRaw(id: string): Promise<unknown> {
    return this.send("GET", `/${encodeURIComponent(id)}/raw`, id);
  }

  create(input: NewWorkflow): Promise<Workflow> {
    return this.send("POST", "", "", { name: input.name, graph: input.graph });
  }

  async importWorkflow({ name, graph, importKey }: ImportedWorkflow) {
    const body = { name, graph, importKey };
    return this.send<{ created: boolean }>("POST", "/import", "", body);
  }

  async rename(id: string, name: string): Promise<void> {
    await this.send("PATCH", `/${encodeURIComponent(id)}`, id, { name });
  }

  async delete(id: string): Promise<void> {
    try {
      await this.send("DELETE", `/${encodeURIComponent(id)}`, id);
    } catch (error) {
      // Already gone, which is what was asked for.
      if (!(error instanceof WorkflowNotFoundError)) throw error;
    }
  }

  saveDraft(id: string, expectedRevision: number, graph: WorkflowGraph): Promise<Draft> {
    const path = `/${encodeURIComponent(id)}/draft`;
    return this.send("PUT", path, id, { revision: expectedRevision, graph });
  }

  publish(id: string, expectedRevision: number): Promise<Version> {
    const path = `/${encodeURIComponent(id)}/publish`;
    return this.send("POST", path, id, { revision: expectedRevision });
  }

  listVersions(id: string): Promise<VersionEntry[]> {
    return this.pages(`/${encodeURIComponent(id)}/versions`, "before", id);
  }

  getVersion(id: string, version: number): Promise<Version> {
    return this.send("GET", `/${encodeURIComponent(id)}/versions/${version}`, id);
  }

  async saveRun({ id, workflowId, events, ...meta }: Omit<RunRecord, "size">): Promise<boolean> {
    const { source, status, startedAt, retryOf, note } = meta;
    try {
      const { kept } = await this.send<{ kept: boolean }>("PUT", this.run(workflowId, id), workflowId, {
        source,
        status,
        startedAt,
        retryOf,
        note,
        events,
      });
      return kept;
    } catch (error) {
      if (error instanceof TooLargeError) return false;
      throw error;
    }
  }

  listRuns(workflowId: string): Promise<RunMeta[]> {
    return this.send("GET", `/${encodeURIComponent(workflowId)}/runs`, workflowId);
  }

  getRun(workflowId: string, runId: string): Promise<RunRecord> {
    return this.send("GET", this.run(workflowId, runId), workflowId);
  }

  async setRunStatus(workflowId: string, runId: string, status: StoredStatus): Promise<void> {
    await this.send("PATCH", this.run(workflowId, runId), workflowId, { status });
  }

  async heartbeat(workflowId: string, runId: string): Promise<void> {
    await this.send("POST", `${this.run(workflowId, runId)}/heartbeat`, workflowId);
  }

  async deleteRun(workflowId: string, runId: string): Promise<void> {
    await this.discard(this.run(workflowId, runId), workflowId);
  }

  async deleteRuns(workflowId: string): Promise<void> {
    await this.discard(`/${encodeURIComponent(workflowId)}/runs`, workflowId);
  }

  private run(workflowId: string, runId: string) {
    return `/${encodeURIComponent(workflowId)}/runs/${encodeURIComponent(runId)}`;
  }

  /** A workflow that is gone took its runs with it. */
  private async discard(path: string, workflowId: string) {
    try {
      await this.send("DELETE", path, workflowId);
    } catch (error) {
      if (!(error instanceof WorkflowNotFoundError)) throw error;
    }
  }

  private async pages<T>(path: string, parameter: string, id = ""): Promise<T[]> {
    const items: T[] = [];
    let next: string | null = null;
    do {
      const query: string = next ? `?${parameter}=${encodeURIComponent(next)}` : "";
      const page: Page<T> = await this.send("GET", path + query, id);
      items.push(...page.items);
      next = page.next;
    } while (next);
    return items;
  }

  private async send<T>(method: string, path: string, id: string, body?: unknown): Promise<T> {
    const request = this.options.fetch ?? fetch;
    let response: Response;
    let value: unknown;
    try {
      response = await request(`${this.options.baseUrl ?? ""}/api/workflows${path}`, {
        method,
        headers: {
          [API_HEADER]: "1",
          ...(this.options.userId && { [USER_HEADER]: this.options.userId }),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      value = await response.json();
    } catch {
      throw new ServerUnavailableError("The server could not be reached.");
    }
    if (!response.ok) {
      const error = toError((value ?? {}) as Partial<ApiErrorBody>, id);
      if (error instanceof SignedOutError) this.options.onSignedOut?.();
      throw error;
    }
    return value as T;
  }
}
